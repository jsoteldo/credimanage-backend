import { Test, TestingModule } from '@nestjs/testing';
import { TransactionsService } from './transactions.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BalanceSyncService } from './balance-sync.service';

describe('TransactionsService - Créditos con Intereses', () => {
  let service: TransactionsService;
  let prisma: PrismaService;
  let audit: AuditService;

  const mockUser = { id: 'usr-1', name: 'Admin Test', role: 'Administrador' };

  const mockBalanceSyncService = {
    syncClientBalances: jest.fn().mockResolvedValue({
      dailyDebtBalance: 0,
      bankDebtBalance: 1100,
      currentBalance: 1100,
      creditExposure: 1100,
      availableCredit: 'Sin límite',
    }),
  };

  const mockPrisma = {
    client: {
      findUnique: jest.fn(),
      update: jest.fn((args) => {
        // Return client with updated balance if increment or decrement is requested
        const increment = args?.data?.currentBalance?.increment || 0;
        const decrement = args?.data?.currentBalance?.decrement || 0;
        return {
          id: args?.where?.id || 'cli-1',
          name: 'Juan Perez',
          clientNumber: 'CLI-1001',
          currentBalance: 1100 + increment - decrement,
          paymentPeriod: 'Mensual',
        };
      }),
    },
    loan: {
      create: jest.fn(({ data }) => ({
        id: 'loan-1',
        ...data,
        installments: data.installments?.create || [],
      })),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(() => ({
        id: 'loan-1',
        totalAmount: 1100,
        paidAmount: 500,
      })),
      update: jest.fn(({ where, data }) => ({
        id: where.id,
        ...data,
      })),
    },
    installment: {
      update: jest.fn(({ where, data }) => ({
        id: where.id,
        ...data,
      })),
      findMany: jest.fn(),
      findFirst: jest.fn(({ where }) => ({
        id:
          where?.id ||
          (where?.installmentNumber
            ? `inst-${where.installmentNumber}`
            : 'inst-1'),
        loanId: where?.loanId || 'loan-1',
        installmentNumber: where?.installmentNumber || 1,
        amount: 220,
        paidAmount: 0,
        dueDate: '2029-12-31',
      })),
      updateMany: jest.fn(),
    },
    creditPurchase: {
      create: jest.fn(({ data }) => ({
        id: 'pur-1',
        ...data,
      })),
      updateMany: jest.fn(),
    },
    payment: {
      create: jest.fn(({ data }) => ({
        id: 'pay-1',
        ...data,
      })),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    balanceAdjustment: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
    },
    $transaction: jest.fn((cb) => cb(mockPrisma)),
  };

  const mockAudit = {
    logAudit: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditService, useValue: mockAudit },
        { provide: BalanceSyncService, useValue: mockBalanceSyncService },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
    prisma = module.get<PrismaService>(PrismaService);
    audit = module.get<AuditService>(AuditService);

    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-02T12:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('Cálculos e Interés Simple', () => {
    it('debe calcular correctamente el interés simple, total y cuotas ajustando centavos en la última cuota', async () => {
      const mockClient = {
        id: 'cli-1',
        name: 'Juan Perez',
        status: 'Activo',
        creditLimit: 2000,
        currentBalance: 0,
      };
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);
      mockPrisma.loan.create.mockImplementation(({ data }) => ({
        id: 'loan-1',
        ...data,
        installments: data.installments.create,
      }));

      // Caso 1: 1000 capital, 10% interes, 5 cuotas -> total 1100, cuota 220
      const result = await service.createLoanCredit(
        'cli-1',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 5,
          frequency: 'Mensual',
          firstDueDate: '2026-11-01',
        },
        mockUser,
      );

      expect(result.loan.capital).toBe(1000);
      expect(result.loan.interestAmount).toBe(100);
      expect(result.loan.totalAmount).toBe(1100);
      expect(result.loan.installmentAmount).toBe(220);
      expect(result.loan.installments).toHaveLength(5);

      // Cada cuota debe ser 220
      result.loan.installments.forEach((inst: any) => {
        expect(inst.amount).toBe(220);
      });
    });

    it('debe ajustar centavos por redondeo en la última cuota', async () => {
      const mockClient = {
        id: 'cli-1',
        name: 'Juan Perez',
        status: 'Activo',
        creditLimit: 2000,
        currentBalance: 0,
      };
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);
      mockPrisma.loan.create.mockImplementation(({ data }) => ({
        id: 'loan-1',
        ...data,
        installments: data.installments.create,
      }));

      // Caso: 1000 capital, 10% interes, 3 cuotas. Total 1100.
      // 1100 / 3 = 366.6666... -> cuota base 366.67.
      // Cuotas: 366.67, 366.67, y la última debe ser ajustada a: 1100 - (366.67 * 2) = 366.66
      const result = await service.createLoanCredit(
        'cli-1',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 3,
          frequency: 'Mensual',
          firstDueDate: '2026-11-01',
        },
        mockUser,
      );

      const insts = result.loan.installments;
      expect(insts[0].amount).toBe(366.66);
      expect(insts[1].amount).toBe(366.66);
      expect(insts[2].amount).toBe(366.68); // Última cuota ajustada para sumar 1100
      const sum = insts.reduce((s: number, i: any) => s + i.amount, 0);
      expect(sum).toBe(1100);
    });

    it('debe calcular cronograma correctamente con frecuencia Cada 20 días (+20 días calendario entre cuotas)', async () => {
      const mockClient = {
        id: 'cli-1',
        name: 'Juan Perez',
        status: 'Activo',
        creditLimit: 5000,
        currentBalance: 0,
      };
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);
      mockPrisma.loan.create.mockImplementation(({ data }) => ({
        id: 'loan-20dias',
        ...data,
        installments: data.installments.create,
      }));

      const result = await service.createLoanCredit(
        'cli-1',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 5,
          frequency: 'Cada 20 días',
          firstDueDate: '2026-11-01',
        },
        mockUser,
      );

      expect(result.loan.frequency).toBe('Cada20Dias');
      expect(result.loan.installments).toHaveLength(5);
      expect(result.loan.installments[0].dueDate).toBe('2026-11-01');
      expect(result.loan.installments[1].dueDate).toBe('2026-11-21');
      expect(result.loan.installments[2].dueDate).toBe('2026-12-11');
      expect(result.loan.installments[3].dueDate).toBe('2026-12-31');
      expect(result.loan.installments[4].dueDate).toBe('2027-01-20');
    });
  });

  describe('Límite de Crédito', () => {
    it('debe permitir crear crédito si no supera el límite de crédito', async () => {
      const mockClient = {
        id: 'cli-1',
        name: 'Juan Perez',
        status: 'Activo',
        creditLimit: 1500,
        currentBalance: 500,
      };
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);
      mockPrisma.loan.create.mockImplementation(({ data }) => ({
        id: 'loan-1',
        ...data,
        installments: data.installments.create,
      }));

      // 800 total crédito + 500 balance = 1300 <= 1500 limit. Permitido.
      const result = await service.createLoanCredit(
        'cli-1',
        {
          capital: 800,
          interestRate: 0,
          installmentsCount: 1,
          frequency: 'Mensual',
          firstDueDate: '2026-11-01',
        },
        mockUser,
      );

      expect(result).toBeDefined();
    });

    it('permite la creación del crédito con intereses aunque supere el límite de compras configurado', async () => {
      const mockClient = {
        id: 'cli-1',
        name: 'Juan Perez',
        status: 'Activo',
        creditLimit: 1500,
        currentBalance: 1000,
      };
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);

      // 800 total crédito + 1000 balance = 1800 > 1500 limit. Permitido (límites desacoplados).
      const result = await service.createLoanCredit(
        'cli-1',
        {
          capital: 800,
          interestRate: 0,
          installmentsCount: 1,
          frequency: 'Mensual',
          firstDueDate: '2026-11-01',
        },
        mockUser,
      );

      expect(result).toBeDefined();
      expect(result.loan).toBeDefined();
    });
  });

  describe('Distribución de Abonos', () => {
    it('debe distribuir el abono a la cuota pendiente más antigua y actualizar su estado a Parcial o Pagada', async () => {
      const mockClient = {
        id: 'cli-1',
        name: 'Juan Perez',
        currentBalance: 1100,
      };
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);

      const mockLoans = [
        {
          id: 'loan-1',
          totalAmount: 1100,
          paidAmount: 0,
          installments: [
            {
              id: 'inst-1',
              loanId: 'loan-1',
              installmentNumber: 1,
              dueDate: '2026-09-18',
              amount: 220,
              paidAmount: 0,
              status: 'Pendiente',
            },
            {
              id: 'inst-2',
              loanId: 'loan-1',
              installmentNumber: 2,
              dueDate: '2026-10-18',
              amount: 220,
              paidAmount: 0,
              status: 'Pendiente',
            },
            {
              id: 'inst-3',
              loanId: 'loan-1',
              installmentNumber: 3,
              dueDate: '2026-11-18',
              amount: 220,
              paidAmount: 0,
              status: 'Pendiente',
            },
          ],
        },
      ];

      mockPrisma.loan.findMany.mockResolvedValue(mockLoans);
      mockPrisma.installment.findMany.mockResolvedValue(
        mockLoans[0].installments,
      );

      // Caso: Abono de S/ 500.
      // Debe pagar completa la cuota 1 (220) e inst-1 status 'Pagada'.
      // Debe pagar completa la cuota 2 (220) e inst-2 status 'Pagada'.
      // Debe pagar parcialmente la cuota 3 (60 pagados, 160 pendientes) e inst-3 status 'Parcial'.
      const result = await service.registerPayment(
        'cli-1',
        {
          amount: 500,
          paymentMethod: 'Efectivo',
        },
        mockUser,
      );

      expect(result).toBeDefined();
      expect(mockPrisma.installment.update).toHaveBeenCalledWith({
        where: { id: 'inst-1' },
        data: expect.objectContaining({ paidAmount: 220, status: 'Pagada' }),
      });
      expect(mockPrisma.installment.update).toHaveBeenCalledWith({
        where: { id: 'inst-2' },
        data: expect.objectContaining({ paidAmount: 220, status: 'Pagada' }),
      });
      expect(mockPrisma.installment.update).toHaveBeenCalledWith({
        where: { id: 'inst-3' },
        data: expect.objectContaining({ paidAmount: 60, status: 'Parcial' }),
      });
    });

    it('debe rechazar abonos que causen un sobrepago accidental', async () => {
      const mockClient = {
        id: 'cli-1',
        name: 'Juan Perez',
        currentBalance: 300,
      };
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);

      // Abono de 500 > balance de 300 -> Rechazar
      await expect(
        service.registerPayment(
          'cli-1',
          {
            amount: 500,
            paymentMethod: 'Efectivo',
          },
          mockUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Validación de Primera Fecha de Vencimiento Retroactiva (Límite 15 días calendario)', () => {
    const mockClient = {
      id: 'cli-retro',
      name: 'Cliente Retroactivo',
      status: 'Activo',
      creditLimit: 5000,
      currentBalance: 0,
    };

    beforeEach(() => {
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);
      mockPrisma.loan.create.mockImplementation(({ data }) => ({
        id: 'loan-retro-1',
        ...data,
        installments: data.installments.create,
      }));
    });

    const getOffsetDateStr = (daysOffset: number): string => {
      const d = new Date();
      d.setDate(d.getDate() + daysOffset);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    it('A: permite fecha de hoy como primera fecha de vencimiento', async () => {
      const today = getOffsetDateStr(0);
      const result = await service.createLoanCredit(
        'cli-retro',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 3,
          frequency: 'Mensual',
          firstDueDate: today,
        },
        mockUser,
      );

      expect(result.loan).toBeDefined();
      expect(result.loan.firstDueDate).toBe(today);
    });

    it('B: permite fecha de ayer (hoy - 1 día) dentro de los 15 días permitidos', async () => {
      const yesterday = getOffsetDateStr(-1);
      const result = await service.createLoanCredit(
        'cli-retro',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 3,
          frequency: 'Mensual',
          firstDueDate: yesterday,
        },
        mockUser,
      );

      expect(result.loan).toBeDefined();
      expect(result.loan.firstDueDate).toBe(yesterday);
    });

    it('C: permite fecha exactamente en el límite de 15 días calendario atrás (hoy - 15 días)', async () => {
      const exactLimitDate = getOffsetDateStr(-15);
      const result = await service.createLoanCredit(
        'cli-retro',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 3,
          frequency: 'Mensual',
          firstDueDate: exactLimitDate,
        },
        mockUser,
      );

      expect(result.loan).toBeDefined();
      expect(result.loan.firstDueDate).toBe(exactLimitDate);
    });

    it('D: rechaza fecha anterior a 15 días (hoy - 16 días) con BadRequestException y mensaje controlado', async () => {
      const beyondLimitDate = getOffsetDateStr(-16);
      await expect(
        service.createLoanCredit(
          'cli-retro',
          {
            capital: 1000,
            interestRate: 10,
            installmentsCount: 3,
            frequency: 'Mensual',
            firstDueDate: beyondLimitDate,
          },
          mockUser,
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'La primera fecha de vencimiento excede el máximo permitido de 15 días hacia atrás.',
        ),
      );
    });

    it('E: permite fechas futuras sin restricciones retroactivas', async () => {
      const futureDate = getOffsetDateStr(30);
      const result = await service.createLoanCredit(
        'cli-retro',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 3,
          frequency: 'Mensual',
          firstDueDate: futureDate,
        },
        mockUser,
      );

      expect(result.loan).toBeDefined();
      expect(result.loan.firstDueDate).toBe(futureDate);
    });
  });

  describe('Cronograma y Estados de Cuotas Retroactivas', () => {
    const mockClient = {
      id: 'cli-cron',
      name: 'Cliente Cronograma',
      status: 'Activo',
      creditLimit: 5000,
      currentBalance: 0,
    };

    beforeEach(() => {
      mockPrisma.client.findUnique.mockResolvedValue(mockClient);
      mockPrisma.loan.create.mockImplementation(({ data }) => ({
        id: 'loan-cron-1',
        ...data,
        installments: data.installments.create,
      }));
    });

    const getOffsetDateStr = (daysOffset: number): string => {
      const d = new Date();
      d.setDate(d.getDate() + daysOffset);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    it('F: primera fecha pasada + Cada 20 días genera cronograma correcto y cuotas vencidas/pendientes', async () => {
      // 10 días atrás con 3 cuotas cada 20 días:
      // Cuota 1: hoy - 10 días (anterior a hoy -> Vencida)
      // Cuota 2: hoy - 10 + 20 = hoy + 10 días (futura -> Pendiente)
      // Cuota 3: hoy + 30 días (futura -> Pendiente)
      const pastDate = getOffsetDateStr(-10);
      const result = await service.createLoanCredit(
        'cli-cron',
        {
          capital: 900,
          interestRate: 10,
          installmentsCount: 3,
          frequency: 'Cada 20 días',
          firstDueDate: pastDate,
        },
        mockUser,
      );

      const insts = result.loan.installments;
      expect(insts).toHaveLength(3);
      expect(insts[0].dueDate).toBe(pastDate);
      expect(insts[0].status).toBe('Vencida');
      expect(insts[0].paidAmount || 0).toBe(0);

      expect(insts[1].status).toBe('Pendiente');
      expect(insts[1].paidAmount || 0).toBe(0);

      expect(insts[2].status).toBe('Pendiente');
      expect(insts[2].paidAmount || 0).toBe(0);
    });

    it('G: primera fecha pasada + Semanal marca múltiples cuotas pasadas como Vencida', async () => {
      // 14 días atrás con frecuencia Semanal (7 días) y 4 cuotas:
      // Cuota 1: hoy - 14 días -> Vencida
      // Cuota 2: hoy - 7 días -> Vencida
      // Cuota 3: hoy -> Pendiente (no anterior a hoy)
      // Cuota 4: hoy + 7 días -> Pendiente
      const past14 = getOffsetDateStr(-14);
      const result = await service.createLoanCredit(
        'cli-cron',
        {
          capital: 1200,
          interestRate: 10,
          installmentsCount: 4,
          frequency: 'Semanal',
          firstDueDate: past14,
        },
        mockUser,
      );

      const insts = result.loan.installments;
      expect(insts).toHaveLength(4);
      expect(insts[0].dueDate).toBe(past14);
      expect(insts[0].status).toBe('Vencida');
      expect(insts[1].status).toBe('Vencida');
      expect(insts[2].status).toBe('Pendiente');
      expect(insts[3].status).toBe('Pendiente');

      // Todas deben tener paidAmount: 0 (sin pagos automáticos)
      insts.forEach((inst: any) => {
        expect(inst.paidAmount || 0).toBe(0);
      });
    });

    it('H: primera fecha pasada + Quincenal mantiene lógica y estados correctos', async () => {
      const past10 = getOffsetDateStr(-10);
      const result = await service.createLoanCredit(
        'cli-cron',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 3,
          frequency: 'Quincenal',
          firstDueDate: past10,
        },
        mockUser,
      );

      const insts = result.loan.installments;
      expect(insts).toHaveLength(3);
      expect(insts[0].status).toBe('Vencida');
      expect(insts[1].status).toBe('Pendiente');
      expect(insts[2].status).toBe('Pendiente');
    });

    it('I: primera fecha pasada + Mensual mantiene lógica y estados correctos', async () => {
      const past10 = getOffsetDateStr(-10);
      const result = await service.createLoanCredit(
        'cli-cron',
        {
          capital: 1000,
          interestRate: 10,
          installmentsCount: 3,
          frequency: 'Mensual',
          firstDueDate: past10,
        },
        mockUser,
      );

      const insts = result.loan.installments;
      expect(insts).toHaveLength(3);
      expect(insts[0].status).toBe('Vencida');
      expect(insts[1].status).toBe('Pendiente');
      expect(insts[2].status).toBe('Pendiente');
    });

    it('J, K, L, M: no altera capital ni intereses, no genera mora automática ni crea pagos ficticios', async () => {
      const past12 = getOffsetDateStr(-12);
      const result = await service.createLoanCredit(
        'cli-cron',
        {
          capital: 1500,
          interestRate: 12,
          installmentsCount: 3,
          frequency: 'Cada 20 días',
          firstDueDate: past12,
        },
        mockUser,
      );

      // Financials intact
      expect(result.loan.capital).toBe(1500);
      expect(result.loan.interestRate).toBe(12);
      expect(result.loan.interestAmount).toBe(180); // 1500 * 12% = 180
      expect(result.loan.totalAmount).toBe(1680); // 1500 + 180 = 1680
      expect(result.loan.paidAmount).toBe(0);
      expect(result.loan.pendingAmount).toBe(1680);

      // No payment creation mock was invoked
      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
    });
  });
});

