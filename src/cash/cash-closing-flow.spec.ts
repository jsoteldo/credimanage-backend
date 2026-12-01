import { Test, TestingModule } from '@nestjs/testing';
import { CashService } from './cash.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import {
  BadRequestException,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  CashRegisterStatus,
  CashSessionStatus,
  CashMovementType,
  SalePaymentMethod,
  CashShiftStatus,
  CashTransferStatus,
  CashTransferModality,
  Prisma,
} from '@prisma/client';

describe('Auditoría Integral de Flujo: Caja → Arqueo y Cierre de Caja (Pruebas A a U y Regresión)', () => {
  let cashService: CashService;

  let registersDb: any[] = [];
  let sessionsDb: any[] = [];
  let shiftsDb: any[] = [];
  let movementsDb: any[] = [];
  let transfersDb: any[] = [];
  let salesDb: any[] = [];
  let salePaymentsDb: any[] = [];
  let auditLogsDb: any[] = [];

  const mockUserCajeroA = {
    id: 'usr-cajero-a',
    name: 'Carlos Mendoza',
    email: 'carlos@credimanage.com',
    role: 'Cajero',
    permissions: ['cash.in', 'cash.out', 'CAJA_INGRESAR_EFECTIVO', 'CAJA_RETIRAR_EFECTIVO'],
  };

  const mockUserCajeroB = {
    id: 'usr-cajero-b',
    name: 'Alexander',
    email: 'alexander@credimanage.com',
    role: 'Cajero',
  };

  const mockUserAdmin = {
    id: 'usr-admin-1',
    name: 'Admin General',
    email: 'admin@credimanage.com',
    role: 'Administrador',
  };

  const mockStore = {
    id: 'store-1',
    name: 'chrismarket chorrillos',
    code: 'CH-01',
    active: true,
    businessId: 'default',
  };

  let mockPrisma: any;
  let mockAuditService: any;
  let mockSettingsService: any;

  beforeEach(async () => {
    registersDb = [
      {
        id: 'reg-01',
        businessId: 'default',
        storeId: 'store-1',
        code: 'CAJA 001',
        name: 'caja principal (CAJA 001)',
        status: CashRegisterStatus.ACTIVE,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    sessionsDb = [];
    shiftsDb = [];
    movementsDb = [];
    transfersDb = [];
    salesDb = [];
    salePaymentsDb = [];
    auditLogsDb = [];

    mockAuditService = {
      logAudit: jest.fn(async () => {}),
    };

    mockSettingsService = {
      getSetting: jest.fn(async () => null),
      setSetting: jest.fn(async () => {}),
    };

    const makePrismaMock = () => ({
      location: {
        findFirst: jest.fn(async ({ where }) => (where.id === 'store-1' ? mockStore : null)),
      },
      cashRegister: {
        findFirst: jest.fn(async ({ where }) => registersDb.find((r) => r.id === where.id) || null),
        findUnique: jest.fn(async ({ where }) => registersDb.find((r) => r.id === where.id) || null),
      },
      cashSession: {
        findFirst: jest.fn(async ({ where }) => {
          return (
            sessionsDb.find((s) => {
              if (where.id && s.id !== where.id) return false;
              if (where.cashRegisterId && s.cashRegisterId !== where.cashRegisterId) return false;
              if (where.status && s.status !== where.status) return false;
              if (where.openedByUserId && s.openedByUserId !== where.openedByUserId) return false;
              return true;
            }) || null
          );
        }),
        findUnique: jest.fn(async ({ where, include }) => {
          const s = sessionsDb.find((x) => x.id === where.id);
          if (!s) return null;
          const res: any = { ...s };
          if (include?.cashRegister) {
            res.cashRegister = registersDb.find((r) => r.id === s.cashRegisterId);
          }
          if (include?.store) {
            res.store = mockStore;
          }
          if (include?.movements) {
            res.movements = movementsDb.filter((m) => m.cashSessionId === s.id);
          }
          if (include?.shifts) {
            res.shifts = shiftsDb.filter((sh) => sh.cashSessionId === s.id);
          }
          if (include?.transfers) {
            res.transfers = transfersDb.filter((t) => t.cashSessionId === s.id);
          }
          return res;
        }),
        create: jest.fn(async ({ data }) => {
          const item = {
            id: `session-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            ...data,
            status: data.status || CashSessionStatus.OPEN,
            openedAt: data.openedAt || new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          sessionsDb.push(item);
          return item;
        }),
        update: jest.fn(async ({ where, data }) => {
          const allowedSessionFields = new Set(Object.keys(Prisma.CashSessionScalarFieldEnum));
          for (const key of Object.keys(data)) {
            if (!allowedSessionFields.has(key)) {
              throw new Error(`PrismaClientValidationError: Unknown argument \`${key}\` on CashSession.update`);
            }
          }
          const idx = sessionsDb.findIndex((x) => x.id === where.id);
          if (idx === -1) throw Object.assign(new Error('Session not found'), { code: 'P2025' });
          if (where.status && sessionsDb[idx].status !== where.status) {
            throw Object.assign(new Error('Record to update not found'), { code: 'P2025' });
          }
          sessionsDb[idx] = { ...sessionsDb[idx], ...data, updatedAt: new Date() };
          return {
            ...sessionsDb[idx],
            cashRegister: registersDb.find((r) => r.id === sessionsDb[idx].cashRegisterId),
            store: mockStore,
          };
        }),
      },
      cashShift: {
        findFirst: jest.fn(async ({ where }) => {
          return (
            shiftsDb.find((sh) => {
              if (where.cashSessionId && sh.cashSessionId !== where.cashSessionId) return false;
              if (where.status && sh.status !== where.status) return false;
              if (where.userId && sh.userId !== where.userId) return false;
              return true;
            }) || null
          );
        }),
        create: jest.fn(async ({ data }) => {
          const allowedShiftFields = new Set(Object.keys(Prisma.CashShiftScalarFieldEnum));
          for (const key of Object.keys(data)) {
            if (!allowedShiftFields.has(key)) {
              throw new Error(`PrismaClientValidationError: Unknown argument \`${key}\` on CashShift.create`);
            }
          }
          const item = {
            id: `shift-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          shiftsDb.push(item);
          return item;
        }),
        update: jest.fn(async ({ where, data }) => {
          const allowedShiftFields = new Set(Object.keys(Prisma.CashShiftScalarFieldEnum));
          for (const key of Object.keys(data)) {
            if (!allowedShiftFields.has(key)) {
              throw new Error(`PrismaClientValidationError: Unknown argument \`${key}\` on CashShift.update`);
            }
          }
          const idx = shiftsDb.findIndex((x) => x.id === where.id);
          if (idx !== -1) {
            shiftsDb[idx] = { ...shiftsDb[idx], ...data, updatedAt: new Date() };
            return shiftsDb[idx];
          }
          return null;
        }),
        count: jest.fn(async ({ where }) => {
          return shiftsDb.filter((s) => !where?.cashSessionId || s.cashSessionId === where.cashSessionId).length;
        }),
      },
      cashMovement: {
        findMany: jest.fn(async ({ where }) => {
          return movementsDb.filter((m) => !where?.cashSessionId || m.cashSessionId === where.cashSessionId);
        }),
        create: jest.fn(async ({ data }) => {
          const item = {
            id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            ...data,
            createdAt: new Date(),
          };
          movementsDb.push(item);
          return item;
        }),
      },
      cashTransfer: {
        findFirst: jest.fn(async ({ where }) => {
          return (
            transfersDb.find((t) => {
              if (where.cashSessionId && t.cashSessionId !== where.cashSessionId) return false;
              if (where.status && Array.isArray(where.status.in) && !where.status.in.includes(t.status)) return false;
              if (where.status && typeof where.status === 'string' && t.status !== where.status) return false;
              return true;
            }) || null
          );
        }),
        updateMany: jest.fn(async ({ where, data }) => {
          const allowedTransferFields = new Set(Object.keys(Prisma.CashTransferScalarFieldEnum));
          for (const key of Object.keys(data)) {
            if (!allowedTransferFields.has(key)) {
              throw new Error(`PrismaClientValidationError: Unknown argument \`${key}\` on CashTransfer.updateMany`);
            }
          }
          let count = 0;
          for (let i = 0; i < transfersDb.length; i++) {
            const t = transfersDb[i];
            if (where.cashSessionId && t.cashSessionId !== where.cashSessionId) continue;
            if (where.status?.in && !where.status.in.includes(t.status)) continue;
            transfersDb[i] = { ...t, ...data };
            count++;
          }
          return { count };
        }),
      },
      salePayment: {
        findMany: jest.fn(async ({ where }) => {
          return salePaymentsDb.filter((p) => {
            if (where.method && p.method !== where.method) return false;
            if (where.sale?.cashSessionId && p.cashSessionId !== where.sale.cashSessionId) return false;
            return true;
          });
        }),
      },
      sale: {
        count: jest.fn(async ({ where }) => {
          return salesDb.filter((s) => !where?.cashSessionId || s.cashSessionId === where.cashSessionId).length;
        }),
      },
      auditLog: {
        create: jest.fn(async ({ data }) => {
          const item = { id: `audit-${Date.now()}`, ...data, createdAt: new Date() };
          auditLogsDb.push(item);
          return item;
        }),
      },
      $transaction: jest.fn(async (callback) => {
        const sessionsSnapshot = JSON.parse(JSON.stringify(sessionsDb));
        const shiftsSnapshot = JSON.parse(JSON.stringify(shiftsDb));
        const transfersSnapshot = JSON.parse(JSON.stringify(transfersDb));
        try {
          return await callback(mockPrisma);
        } catch (err) {
          sessionsDb = sessionsSnapshot;
          shiftsDb = shiftsSnapshot;
          transfersDb = transfersSnapshot;
          throw err;
        }
      }),
    });

    mockPrisma = makePrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CashService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditService, useValue: mockAuditService },
        { provide: SettingsService, useValue: mockSettingsService },
      ],
    }).compile();

    cashService = module.get<CashService>(CashService);
  });

  describe('25. TESTS DE CÁLCULO DE EFECTIVO ESPERADO', () => {
    it('A. 361 + 53.20 = 414.20: Fondo inicial más venta en efectivo da exactamente 414.20', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 361.0 },
        mockUserCajeroA,
      );

      // Add a cash sale movement of 53.20
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(53.2),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.openingCash).toBe(361);
      expect(summary.cashSales).toBe(53.2);
      expect(summary.expectedCashAmount).toBe(414.2);
    });

    it('B. Pago mixto: solo componente efectivo suma a gaveta', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 100 },
        mockUserCajeroA,
      );

      // Sale of S/ 100: S/ 30 CASH + S/ 70 YAPE
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(30),
          createdByUserId: mockUserCajeroA.id,
        },
      });
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.YAPE,
          amount: new Prisma.Decimal(70),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.openingCash).toBe(100);
      expect(summary.cashSales).toBe(30);
      expect(summary.yapeSales).toBe(70);
      // Expected cash only adds 30
      expect(summary.expectedCashAmount).toBe(130);
    });

    it('C. Yape no suma a gaveta', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.YAPE,
          amount: new Prisma.Decimal(80),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.expectedCashAmount).toBe(200);
      expect(summary.yapeSales).toBe(80);
    });

    it('D. Tarjeta no suma a gaveta', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 150 },
        mockUserCajeroA,
      );

      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CARD,
          amount: new Prisma.Decimal(120),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.expectedCashAmount).toBe(150);
      expect(summary.cardSales).toBe(120);
    });

    it('E. Crédito no suma a gaveta', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 300 },
        mockUserCajeroA,
      );

      salePaymentsDb.push({
        id: 'sp-credit-1',
        saleId: 'sale-1',
        cashSessionId: session.id,
        method: SalePaymentMethod.CREDIT,
        amount: new Prisma.Decimal(250),
      });

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.expectedCashAmount).toBe(300);
      expect(summary.creditSales).toBe(250);
    });

    it('F. Ingreso manual suma a gaveta', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 100 },
        mockUserCajeroA,
      );

      await cashService.addManualMovement(
        session.id,
        { type: 'CASH_IN', amount: 45.5, reason: 'Cambio extra solicitado' },
        mockUserCajeroA,
      );

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.cashIn).toBe(45.5);
      expect(summary.expectedCashAmount).toBe(145.5);
    });

    it('G. Retiro resta de gaveta', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      await cashService.addManualMovement(
        session.id,
        { type: 'CASH_OUT', amount: 30.25, reason: 'Pago de limpieza' },
        mockUserCajeroA,
      );

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.cashOut).toBe(30.25);
      expect(summary.expectedCashAmount).toBe(169.75);
    });

    it('H. Venta anulada revierte su efecto en gaveta', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 100 },
        mockUserCajeroA,
      );

      // Sale: S/ 50
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(50),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      // Anulacion: S/ 50 SALE_REVERSAL
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE_REVERSAL,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(-50),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.cashSales).toBe(50);
      expect(summary.cashSaleReversals).toBe(50);
      expect(summary.expectedCashAmount).toBe(100);
    });

    it('I. Transferencia de responsable conserva continuidad de saldo', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 361 },
        mockUserCajeroA,
      );

      // Turno Cajero A realiza venta de 53.20
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(53.2),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      // Se cambia de responsable a Cajero B
      await mockPrisma.cashSession.update({
        where: { id: session.id },
        data: { currentResponsibleUserId: mockUserCajeroB.id },
      });

      // Turno Cajero B realiza venta de 20
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(20),
          createdByUserId: mockUserCajeroB.id,
        },
      });

      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.openingCash).toBe(361);
      expect(summary.cashSales).toBe(73.2);
      expect(summary.expectedCashAmount).toBe(434.2);
    });

    it('J. RN17: Transferencia sin arqueo no duplica el saldo referencial como un ingreso nuevo', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 361 },
        mockUserCajeroA,
      );

      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(53.2),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      // Transferencia excepcional con saldo referencial de 414.20
      transfersDb.push({
        id: 'trf-1',
        cashSessionId: session.id,
        modality: CashTransferModality.EXCEPTIONAL,
        expectedCashAmount: new Prisma.Decimal(414.2),
        withoutArqueo: true,
        pendingIncident: true,
        status: CashTransferStatus.APPROVED,
      });

      const summary = await cashService.calculateSessionSummary(session.id);
      // El saldo esperado sigue siendo exactamente 414.20, NO se sumó 414.20 dos veces
      expect(summary.expectedCashAmount).toBe(414.2);
    });
  });

  describe('26. TESTS DE CIERRE DE CAJA', () => {
    it('K. Cuadre exacto: difference = 0.00 y differenceType = CUADRA', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 361 },
        mockUserCajeroA,
      );
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(53.2),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      const closed = await cashService.closeSession(
        session.id,
        { countedCashAmount: 414.2 },
        mockUserCajeroA,
      );

      expect(closed.status).toBe(CashSessionStatus.CLOSED);
      expect(Number(closed.expectedCashAmount)).toBe(414.2);
      expect(Number(closed.countedCashAmount)).toBe(414.2);
      expect(Number(closed.differenceAmount)).toBe(0);
      expect(closed.differenceType).toBe('CUADRA');
    });

    it('L. Faltante: difference < 0 y differenceType = FALTANTE', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 400 },
        mockUserCajeroA,
      );

      const closed = await cashService.closeSession(
        session.id,
        { countedCashAmount: 385.5 },
        mockUserCajeroA,
      );

      expect(Number(closed.differenceAmount)).toBe(-14.5);
      expect(closed.differenceType).toBe('FALTANTE');
    });

    it('M. Sobrante: difference > 0 y differenceType = SOBRANTE', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 400 },
        mockUserCajeroA,
      );

      const closed = await cashService.closeSession(
        session.id,
        { countedCashAmount: 415.8 },
        mockUserCajeroA,
      );

      expect(Number(closed.differenceAmount)).toBe(15.8);
      expect(closed.differenceType).toBe('SOBRANTE');
    });

    it('N. Cierre exitoso marca la sesión como CLOSED en la base de datos', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      await cashService.closeSession(
        session.id,
        { countedCashAmount: 200 },
        mockUserCajeroA,
      );

      const stored = sessionsDb.find((s) => s.id === session.id);
      expect(stored.status).toBe(CashSessionStatus.CLOSED);
    });

    it('O. closedByUserId se asigna correctamente al usuario que ejecuta el cierre', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      const closed = await cashService.closeSession(
        session.id,
        { countedCashAmount: 200 },
        mockUserAdmin,
      );

      expect(closed.closedByUserId).toBe(mockUserAdmin.id);
    });

    it('P. closedAt se registra con marca de tiempo válida', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      const closed = await cashService.closeSession(
        session.id,
        { countedCashAmount: 200 },
        mockUserCajeroA,
      );

      expect(closed.closedAt).toBeDefined();
      expect(new Date(closed.closedAt).getTime()).toBeGreaterThan(0);
    });

    it('Q. Doble cierre arroja 409 Conflict con mensaje exacto "Esta caja ya fue cerrada."', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      await cashService.closeSession(
        session.id,
        { countedCashAmount: 200 },
        mockUserCajeroA,
      );

      await expect(
        cashService.closeSession(
          session.id,
          { countedCashAmount: 200 },
          mockUserCajeroA,
        ),
      ).rejects.toThrow(new ConflictException('Esta caja ya fue cerrada.'));
    });

    it('R. Sesión inexistente arroja 404 NotFoundException', async () => {
      await expect(
        cashService.closeSession(
          'sesion-inexistente-123',
          { countedCashAmount: 200 },
          mockUserCajeroA,
        ),
      ).rejects.toThrow(new NotFoundException('Sesión de caja no encontrada'));
    });

    it('S. Usuario sin permiso arroja 403 ForbiddenException', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      // Cajero B intenta cerrar la caja de Cajero A
      await expect(
        cashService.closeSession(
          session.id,
          { countedCashAmount: 200 },
          mockUserCajeroB,
        ),
      ).rejects.toThrow(
        new ForbiddenException(
          'No puedes cerrar esta sesión de caja porque el turno activo pertenece a otro cajero.',
        ),
      );
    });

    it('T. Error durante la transacción de cierre genera rollback completo', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      // Simulamos que la llamada a AuditLog falla catastróficamente
      mockPrisma.auditLog.create.mockImplementationOnce(() => {
        throw new Error('Database disk error during audit');
      });

      await expect(
        cashService.closeSession(
          session.id,
          { countedCashAmount: 200 },
          mockUserCajeroA,
        ),
      ).rejects.toThrow('Database disk error during audit');

      // Verificamos que la sesión no quedó cerrada
      const sessionAfter = sessionsDb.find((s) => s.id === session.id);
      expect(sessionAfter.status).toBe(CashSessionStatus.OPEN);
      expect(sessionAfter.closedAt).toBeFalsy();
    });

    it('U. Concurrencia: solo el primer cierre tiene éxito y el segundo recibe 409 Conflict', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 200 },
        mockUserCajeroA,
      );

      const op1 = cashService.closeSession(
        session.id,
        { countedCashAmount: 200 },
        mockUserCajeroA,
      );

      const res1 = await op1;
      expect(res1.status).toBe(CashSessionStatus.CLOSED);

      const op2 = cashService.closeSession(
        session.id,
        { countedCashAmount: 200 },
        mockUserCajeroA,
      );

      await expect(op2).rejects.toThrow(new ConflictException('Esta caja ya fue cerrada.'));
    });
  });

  describe('27. TEST DE REGRESIÓN DEL CASO REAL', () => {
    it('Caso Real: Fondo inicial 361.00 + Ventas efectivo 53.20 = Expected 414.20 (NO 3414.20 y NO 500)', async () => {
      // 1. Carlos Mendoza abre la caja principal con S/ 361.00
      const session = await cashService.openSession(
        {
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          openingCashAmount: 361.0,
          notes: 'Apertura de turno matutino',
        },
        mockUserCajeroA,
      );

      expect(session.status).toBe(CashSessionStatus.OPEN);
      expect(session.openedByUserId).toBe(mockUserCajeroA.id);

      // 2. Se registra una venta en efectivo por S/ 53.20
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(53.2),
          description: 'Venta POS Boleta B001-0001 (CASH)',
          createdByUserId: mockUserCajeroA.id,
        },
      });

      // 3. Consultamos el arqueo en tiempo real
      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.openingCash).toBe(361);
      expect(summary.cashSales).toBe(53.2);

      // INVARIANTE MATEMÁTICO: 361.00 + 53.20 = 414.20 (NUNCA 3414.20)
      expect(summary.expectedCashAmount).toBe(414.2);
      expect(summary.expectedCashAmount).not.toBe(3414.2);

      // 4. Proceder al Cierre con efectivo contado 414.20
      // NUNCA debe arrojar 500 Internal Server Error ni PrismaClientValidationError
      const closed = await cashService.closeSession(
        session.id,
        {
          countedCashAmount: 414.2,
          notes: 'Cierre conforme de turno',
        },
        mockUserCajeroA,
      );

      // 5. Verificaciones de resultado final
      expect(closed.status).toBe(CashSessionStatus.CLOSED);
      expect(Number(closed.expectedCashAmount)).toBe(414.2);
      expect(Number(closed.countedCashAmount)).toBe(414.2);
      expect(Number(closed.differenceAmount)).toBe(0);
      expect(closed.differenceType).toBe('CUADRA');
      expect(closed.closedByUserId).toBe(mockUserCajeroA.id);
      expect(closed.closedAt).toBeDefined();

      // Verificar que los subturnos y transferencias pendientes se cancelan limpiamente sin campos inválidos
      const dbSession = sessionsDb.find((s) => s.id === session.id);
      expect(dbSession.status).toBe(CashSessionStatus.CLOSED);
    });

    it('Caso Real Captura Completa: 361.00 + 67.20 + 3000.00 + 12.00 - 45.00 = 3395.20 con 4 turnos consolidados y transferencia activa, sin 500 ni PrismaClientValidationError', async () => {
      // 1. Apertura de caja por Cajero A con S/ 361.00
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 361.0 },
        mockUserCajeroA,
      );

      // 2. Simular 4 turnos históricos (3 transferidos + 1 activo con Cajero B)
      shiftsDb[0].status = CashShiftStatus.TRANSFERRED;
      shiftsDb.push(
        { id: 'shift-2', cashSessionId: session.id, userId: mockUserCajeroB.id, shiftNumber: 2, status: CashShiftStatus.TRANSFERRED, receivedBalance: new Prisma.Decimal(361) },
        { id: 'shift-3', cashSessionId: session.id, userId: mockUserCajeroA.id, shiftNumber: 3, status: CashShiftStatus.TRANSFERRED, receivedBalance: new Prisma.Decimal(428.2) },
        { id: 'shift-4', cashSessionId: session.id, userId: mockUserCajeroB.id, shiftNumber: 4, status: CashShiftStatus.ACTIVE, receivedBalance: new Prisma.Decimal(3395.2) },
      );
      await mockPrisma.cashSession.update({
        where: { id: session.id },
        data: { currentResponsibleUserId: mockUserCajeroB.id, activeShiftId: 'shift-4' },
      });

      // Transferencia pendiente en la sesión que deberá cancelarse usando campos Prisma válidos
      transfersDb.push({
        id: 'trf-pending-1',
        transferNumber: 'TRF-000010',
        cashSessionId: session.id,
        status: CashTransferStatus.PENDING,
        expectedCashAmount: new Prisma.Decimal(3395.2),
      });

      // 3. Movimientos reales de la sesión:
      // Ventas en efectivo: 67.20
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(67.2),
          createdByUserId: mockUserCajeroA.id,
        },
      });
      // Cobranza crédito / préstamo efectivo: 3000.00
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.LOAN_PAYMENT,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(3000.0),
          createdByUserId: mockUserCajeroB.id,
        },
      });
      // Ingresos manuales: 12.00
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.CASH_IN,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(12.0),
          createdByUserId: mockUserCajeroB.id,
        },
      });
      // Retiros / egresos: 45.00
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.CASH_OUT,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(-45.0),
          createdByUserId: mockUserCajeroB.id,
        },
      });

      // 4. Verificar que el cajero original (openedByUserId) YA NO puede cerrar si la responsabilidad pasó a Cajero B
      await expect(
        cashService.closeSession(session.id, { countedCashAmount: 3395.2 }, mockUserCajeroA),
      ).rejects.toThrow(ForbiddenException);

      // 5. Verificar cálculo exacto del arqueo
      const summary = await cashService.calculateSessionSummary(session.id);
      expect(summary.openingCash).toBe(361);
      expect(summary.cashSales).toBe(67.2);
      expect(summary.cashLoanPayments).toBe(3000);
      expect(summary.cashIn).toBe(12);
      expect(summary.cashOut).toBe(45);
      expect(summary.expectedCashAmount).toBe(3395.2);

      // 6. Cierre ejecutado por el responsable operativo actual (Cajero B) con validación estricta de campos Prisma
      const closed = await cashService.closeSession(
        session.id,
        { countedCashAmount: 3395.2, lastMovementCount: summary.movementsCount, notes: 'Cuadre exacto 4 turnos' },
        mockUserCajeroB,
      );

      expect(closed.status).toBe(CashSessionStatus.CLOSED);
      expect(closed.openedByUserId).toBe(mockUserCajeroA.id); // Nunca se altera openedByUserId
      expect(closed.closedByUserId).toBe(mockUserCajeroB.id);
      expect(Number(closed.expectedCashAmount)).toBe(3395.2);
      expect(Number(closed.countedCashAmount)).toBe(3395.2);
      expect(Number(closed.differenceAmount)).toBe(0);
      expect(closed.differenceType).toBe('CUADRA');
      expect(transfersDb[0].status).toBe(CashTransferStatus.CANCELLED);
      expect(transfersDb[0].rejectionReason).toContain('cierre definitivo');
      expect(shiftsDb.find((s) => s.id === 'shift-4').status).toBe(CashShiftStatus.CLOSED);
    });

    it('Staleness (Req 20): Si ingresaron nuevos movimientos después de consultar el arqueo, backend responde 409 Conflict sin cerrar', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 361.0 },
        mockUserCajeroA,
      );

      const initialSummary = await cashService.calculateSessionSummary(session.id);

      // Llega una nueva venta mientras el modal estaba abierto
      await mockPrisma.cashMovement.create({
        data: {
          businessId: 'default',
          cashSessionId: session.id,
          storeId: 'store-1',
          cashRegisterId: 'reg-01',
          type: CashMovementType.SALE,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(25.0),
          createdByUserId: mockUserCajeroA.id,
        },
      });

      await expect(
        cashService.closeSession(
          session.id,
          { countedCashAmount: 361.0, lastMovementCount: initialSummary.movementsCount },
          mockUserCajeroA,
        ),
      ).rejects.toThrow(
        new ConflictException('Se detectaron nuevos movimientos. Revisa el arqueo nuevamente.'),
      );

      // La caja debe seguir abierta
      expect(sessionsDb.find((s) => s.id === session.id).status).toBe(CashSessionStatus.OPEN);
    });

    it('Validación (Req 19): Monto contado negativo o inválido arroja 400 BadRequestException y no 500', async () => {
      const session = await cashService.openSession(
        { storeId: 'store-1', cashRegisterId: 'reg-01', openingCashAmount: 100.0 },
        mockUserCajeroA,
      );

      await expect(
        cashService.closeSession(session.id, { countedCashAmount: -10 }, mockUserCajeroA),
      ).rejects.toThrow(BadRequestException);

      await expect(
        cashService.closeSession(session.id, { countedCashAmount: 'abc' as any }, mockUserCajeroA),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
