import { Test, TestingModule } from '@nestjs/testing';
import { CashService } from './cash.service';
import { SalesService } from '../sales/sales.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { BalanceSyncService } from '../transactions/balance-sync.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  CashRegisterStatus,
  CashSessionStatus,
  CashShiftStatus,
  CashTransferModality,
  CashTransferStatus,
  SalePaymentMethod,
  ProductSaleType,
  Prisma,
} from '@prisma/client';

describe('Módulo de Transferencia de Caja y Relevo de Cajeros (RN01–RN30 y CP01–CP20)', () => {
  let cashService: CashService;
  let salesService: SalesService;

  let registersDb: any[] = [];
  let sessionsDb: any[] = [];
  let shiftsDb: any[] = [];
  let transfersDb: any[] = [];
  let movementsDb: any[] = [];
  let salesDb: any[] = [];
  let usersDb: any[] = [];
  let receiptSeq = 0;

  const userAdmin = {
    id: 'usr-admin-1',
    name: 'Carlos Admin',
    email: 'admin@credimanage.com',
    role: 'Administrador',
    status: 'Activo',
  };

  const userCajeroA = {
    id: 'usr-cajero-a',
    name: 'Pedro Cajero A',
    email: 'cajero.a@credimanage.com',
    role: 'Cajero',
    status: 'Activo',
  };

  const userCajeroB = {
    id: 'usr-cajero-b',
    name: 'Lucía Cajera B',
    email: 'cajero.b@credimanage.com',
    role: 'Cajero',
    status: 'Activo',
  };

  const userCarlosMendoza = {
    id: 'usr-carlos-mendoza',
    name: 'Carlos Mendoza',
    email: 'carlos.mendoza@credimanage.com',
    role: 'Cajero',
    permissions: ['cash.cash_in', 'cash.cash_out'],
    status: 'Activo',
  };

  const userAlexander = {
    id: 'usr-alexander',
    name: 'Alexander',
    email: 'alexander@credimanage.com',
    role: 'Cajero',
    permissions: ['cash.cash_in', 'cash.cash_out'],
    status: 'Activo',
  };

  const mockStore = {
    id: 'store-centro',
    name: 'Tienda Centro',
    code: 'TC-01',
    type: 'STORE',
    active: true,
    businessId: 'default',
  };

  let mockPrisma: any;
  let mockAuditService: any;

  beforeEach(async () => {
    usersDb = [userAdmin, userCajeroA, userCajeroB, userCarlosMendoza, userAlexander];
    registersDb = [
      {
        id: 'reg-01',
        businessId: 'default',
        storeId: 'store-centro',
        code: 'CAJA-01',
        name: 'Caja Principal 01',
        status: CashRegisterStatus.ACTIVE,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
    sessionsDb = [];
    shiftsDb = [];
    transfersDb = [];
    movementsDb = [];
    salesDb = [];
    receiptSeq = 0;

    mockAuditService = {
      logAudit: jest.fn(async () => {}),
    };

    const findUser = (id?: string | null) =>
      usersDb.find((u) => u.id === id) || null;

    mockPrisma = {
      user: {
        findUnique: jest.fn(async ({ where }) => findUser(where.id)),
        findMany: jest.fn(async () => usersDb),
      },
      location: {
        findFirst: jest.fn(async ({ where }) => {
          if (where.id === 'store-centro') return mockStore;
          return null;
        }),
      },
      cashRegister: {
        findUnique: jest.fn(async ({ where }) =>
          registersDb.find((r) => r.id === where.id) || null,
        ),
        findFirst: jest.fn(async ({ where }) =>
          registersDb.find((r) => !where.id || r.id === where.id) || null,
        ),
        findMany: jest.fn(async () => registersDb),
      },
      cashSession: {
        findUnique: jest.fn(async ({ where }) => {
          const s = sessionsDb.find((ses) => ses.id === where.id);
          if (!s) return null;
          return {
            ...s,
            cashRegister: registersDb.find((r) => r.id === s.cashRegisterId),
            store: mockStore,
            openedByUser: findUser(s.openedByUserId),
            currentResponsibleUser: findUser(s.currentResponsibleUserId),
            closedByUser: findUser(s.closedByUserId),
            movements: movementsDb.filter((m) => m.cashSessionId === s.id),
            sales: salesDb.filter((sale) => sale.cashSessionId === s.id),
            shifts: shiftsDb
              .filter((sh) => sh.cashSessionId === s.id)
              .map((sh) => ({ ...sh, user: findUser(sh.userId) })),
            transfers: transfersDb
              .filter((tr) => tr.cashSessionId === s.id)
              .map((tr) => ({
                ...tr,
                fromUser: findUser(tr.fromUserId),
                toUser: findUser(tr.toUserId),
                requestedByUser: findUser(tr.requestedByUserId),
                authorizedByUser: findUser(tr.authorizedByUserId),
              })),
          };
        }),
        findFirst: jest.fn(async ({ where }) => {
          const match = sessionsDb.find((ses) => {
            if (where.id && ses.id !== where.id) return false;
            if (where.cashRegisterId && ses.cashRegisterId !== where.cashRegisterId)
              return false;
            if (where.storeId && ses.storeId !== where.storeId) return false;
            if (where.status && ses.status !== where.status) return false;
            if (
              where.openedByUserId &&
              ses.openedByUserId !== where.openedByUserId
            )
              return false;
            if (
              where.currentResponsibleUserId &&
              ses.currentResponsibleUserId !== where.currentResponsibleUserId
            )
              return false;
            return true;
          });
          if (!match) return null;
          return {
            ...match,
            cashRegister: registersDb.find((r) => r.id === match.cashRegisterId),
            store: mockStore,
            openedByUser: findUser(match.openedByUserId),
            currentResponsibleUser: findUser(match.currentResponsibleUserId),
          };
        }),
        findMany: jest.fn(async ({ where }) => {
          return sessionsDb
            .filter((ses) => {
              if (where?.storeId && ses.storeId !== where.storeId) return false;
              if (where?.status && ses.status !== where.status) return false;
              return true;
            })
            .map((ses) => ({
              ...ses,
              cashRegister: registersDb.find((r) => r.id === ses.cashRegisterId),
              store: mockStore,
              openedByUser: findUser(ses.openedByUserId),
              currentResponsibleUser: findUser(ses.currentResponsibleUserId),
            }));
        }),
        count: jest.fn(async () => sessionsDb.length),
        create: jest.fn(async ({ data }) => {
          const ses = {
            id: `ses-${sessionsDb.length + 1}`,
            ...data,
            openedAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          sessionsDb.push(ses);
          return ses;
        }),
        update: jest.fn(async ({ where, data }) => {
          const ses = sessionsDb.find((s) => s.id === where.id);
          if (ses) Object.assign(ses, data);
          return {
            ...ses,
            cashRegister: registersDb.find((r) => r.id === ses?.cashRegisterId),
            store: mockStore,
          };
        }),
      },
      cashShift: {
        create: jest.fn(async ({ data }) => {
          const allowedFields = new Set([
            'id',
            'businessId',
            'cashSessionId',
            'cashRegisterId',
            'storeId',
            'userId',
            'shiftNumber',
            'startedAt',
            'endedAt',
            'receivedBalance',
            'deliveredBalance',
            'expectedBalance',
            'countedBalance',
            'differenceAmount',
            'status',
            'notes',
            'createdAt',
            'updatedAt',
          ]);
          for (const key of Object.keys(data)) {
            if (!allowedFields.has(key)) {
              throw new Error(
                `PrismaClientValidationError: Invalid \`cashShift.create()\` invocation: Unknown argument \`${key}\`.`,
              );
            }
          }
          if (data.receivedBalance === undefined || data.receivedBalance === null) {
            throw new Error(
              `PrismaClientValidationError: Invalid \`cashShift.create()\` invocation: Argument \`receivedBalance\` for data.receivedBalance is missing.`,
            );
          }
          const sh = {
            id: `shift-${shiftsDb.length + 1}`,
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          shiftsDb.push(sh);
          return sh;
        }),
        findFirst: jest.fn(async ({ where }) => {
          return (
            shiftsDb.find(
              (sh) =>
                (!where.cashSessionId || sh.cashSessionId === where.cashSessionId) &&
                (!where.status || sh.status === where.status),
            ) || null
          );
        }),
        update: jest.fn(async ({ where, data }) => {
          const allowedFields = new Set([
            'id',
            'businessId',
            'cashSessionId',
            'cashRegisterId',
            'storeId',
            'userId',
            'shiftNumber',
            'startedAt',
            'endedAt',
            'receivedBalance',
            'deliveredBalance',
            'expectedBalance',
            'countedBalance',
            'differenceAmount',
            'status',
            'notes',
            'createdAt',
            'updatedAt',
          ]);
          for (const key of Object.keys(data)) {
            if (!allowedFields.has(key)) {
              throw new Error(
                `PrismaClientValidationError: Invalid \`cashShift.update()\` invocation: Unknown argument \`${key}\`.`,
              );
            }
          }
          const sh = shiftsDb.find((s) => s.id === where.id);
          if (sh) Object.assign(sh, data);
          return sh;
        }),
        count: jest.fn(async ({ where }) =>
          shiftsDb.filter(
            (sh) => !where?.cashSessionId || sh.cashSessionId === where.cashSessionId,
          ).length,
        ),
      },
      cashTransfer: {
        create: jest.fn(async ({ data }) => {
          const allowedTransferFields = new Set(Object.keys(Prisma.CashTransferScalarFieldEnum));
          for (const key of Object.keys(data)) {
            if (!allowedTransferFields.has(key)) {
              throw new Error(
                `PrismaClientValidationError: Invalid \`cashTransfer.create()\` invocation: Unknown argument \`${key}\`.`,
              );
            }
          }
          const tr = {
            id: `trf-${transfersDb.length + 1}`,
            arqueoPerformed: false,
            pendingIncident: false,
            requestedAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          transfersDb.push(tr);
          return {
            ...tr,
            cashRegister: registersDb.find((r) => r.id === tr.cashRegisterId),
            store: mockStore,
            fromUser: findUser(tr.fromUserId),
            toUser: findUser(tr.toUserId),
            requestedByUser: findUser(tr.requestedByUserId),
            authorizedByUser: findUser(tr.authorizedByUserId),
          };
        }),
        findFirst: jest.fn(async ({ where }) => {
          const tr = transfersDb.find((t) => {
            if (where.cashSessionId && t.cashSessionId !== where.cashSessionId)
              return false;
            if (where.status?.in && !where.status.in.includes(t.status))
              return false;
            if (typeof where.status === 'string' && t.status !== where.status)
              return false;
            return true;
          });
          if (!tr) return null;
          return {
            ...tr,
            fromUser: findUser(tr.fromUserId),
            toUser: findUser(tr.toUserId),
            requestedByUser: findUser(tr.requestedByUserId),
            authorizedByUser: findUser(tr.authorizedByUserId),
          };
        }),
        findUnique: jest.fn(async ({ where }) => {
          const tr = transfersDb.find((t) => t.id === where.id);
          if (!tr) return null;
          return {
            ...tr,
            cashRegister: registersDb.find((r) => r.id === tr.cashRegisterId),
            store: mockStore,
            fromUser: findUser(tr.fromUserId),
            toUser: findUser(tr.toUserId),
            requestedByUser: findUser(tr.requestedByUserId),
            authorizedByUser: findUser(tr.authorizedByUserId),
          };
        }),
        findMany: jest.fn(async ({ where }) => {
          return transfersDb
            .filter((t) => {
              if (where?.storeId && t.storeId !== where.storeId) return false;
              if (where?.cashRegisterId && t.cashRegisterId !== where.cashRegisterId)
                return false;
              if (where?.status && t.status !== where.status) return false;
              if (where?.modality && t.modality !== where.modality) return false;
              return true;
            })
            .map((tr) => ({
              ...tr,
              cashRegister: registersDb.find((r) => r.id === tr.cashRegisterId),
              store: mockStore,
              fromUser: findUser(tr.fromUserId),
              toUser: findUser(tr.toUserId),
              requestedByUser: findUser(tr.requestedByUserId),
              authorizedByUser: findUser(tr.authorizedByUserId),
            }));
        }),
        update: jest.fn(async ({ where, data }) => {
          const allowedTransferFields = new Set(Object.keys(Prisma.CashTransferScalarFieldEnum));
          for (const key of Object.keys(data)) {
            if (!allowedTransferFields.has(key)) {
              throw new Error(
                `PrismaClientValidationError: Invalid \`cashTransfer.update()\` invocation: Unknown argument \`${key}\`.`,
              );
            }
          }
          const tr = transfersDb.find((t) => t.id === where.id);
          if (tr) Object.assign(tr, data);
          return {
            ...tr,
            cashRegister: registersDb.find((r) => r.id === tr?.cashRegisterId),
            store: mockStore,
            fromUser: findUser(tr?.fromUserId),
            toUser: findUser(tr?.toUserId),
            requestedByUser: findUser(tr?.requestedByUserId),
            authorizedByUser: findUser(tr?.authorizedByUserId),
          };
        }),
        updateMany: jest.fn(async ({ where, data }) => {
          const allowedTransferFields = new Set(Object.keys(Prisma.CashTransferScalarFieldEnum));
          for (const key of Object.keys(data || {})) {
            if (!allowedTransferFields.has(key)) {
              throw new Error(
                `PrismaClientValidationError: Invalid \`cashTransfer.updateMany()\` invocation: Unknown argument \`${key}\`.`,
              );
            }
          }
          let count = 0;
          for (const t of transfersDb) {
            if (where?.cashSessionId && t.cashSessionId !== where.cashSessionId) continue;
            if (where?.status?.in && !where.status.in.includes(t.status)) continue;
            Object.assign(t, data);
            count++;
          }
          return { count };
        }),
        count: jest.fn(async () => transfersDb.length),
      },
      cashMovement: {
        create: jest.fn(async ({ data }) => {
          const mov = {
            id: `mov-${movementsDb.length + 1}`,
            ...data,
            createdAt: new Date(),
          };
          movementsDb.push(mov);
          return mov;
        }),
        findMany: jest.fn(async () => movementsDb),
        count: jest.fn(async () => movementsDb.length),
      },
      product: {
        findMany: jest.fn(async () => [
          {
            id: 'prod-1',
            businessId: 'default',
            sku: 'PROD-001',
            barcode: '7750001',
            name: 'Producto Demo',
            saleType: ProductSaleType.UNIT,
            salePrice: new Prisma.Decimal(50),
            defaultMinStock: 5,
            active: true,
            kitComponents: [],
          },
        ]),
        findUnique: jest.fn(async () => ({ defaultMinStock: 5 })),
      },
      sale: {
        findFirst: jest.fn(
          async () => salesDb[salesDb.length - 1] || null,
        ),
        count: jest.fn(
          async ({ where }) =>
            salesDb.filter(
              (s) => !where?.cashSessionId || s.cashSessionId === where.cashSessionId,
            ).length,
        ),
        create: jest.fn(async ({ data }) => {
          const sale = {
            id: `sale-${salesDb.length + 1}`,
            ...data,
            createdAt: new Date(),
          };
          salesDb.push(sale);
          return sale;
        }),
        findUnique: jest.fn(async ({ where }) => {
          const s = salesDb.find((sale) => sale.id === where.id);
          if (!s) return null;
          return {
            ...s,
            store: mockStore,
            client: null,
            items: [],
            payments: [{ id: 'pay-1', method: 'CASH', amount: s.total, createdAt: new Date() }],
            receipt: { id: 'rec-1', number: 'B001-000001' },
          };
        }),
      },
      saleItem: {
        create: jest.fn(async ({ data }) => data),
      },
      salePayment: {
        create: jest.fn(async ({ data }) => data),
        findMany: jest.fn(async () => []),
      },
      receipt: {
        create: jest.fn(async ({ data }) => data),
      },
      inventoryStock: {
        findUnique: jest.fn(async () => ({
          id: 'stk-1',
          locationId: 'store-centro',
          productId: 'prod-1',
          quantity: 100,
          minimumStock: 5,
        })),
        update: jest.fn(async () => ({})),
      },
      inventoryMovement: {
        create: jest.fn(async () => ({})),
      },
      $transaction: jest.fn(async (cb) => {
        const snapSessions = JSON.parse(JSON.stringify(sessionsDb));
        const snapShifts = JSON.parse(JSON.stringify(shiftsDb));
        const snapTransfers = JSON.parse(JSON.stringify(transfersDb));
        const snapMovements = JSON.parse(JSON.stringify(movementsDb));
        try {
          return await cb(mockPrisma);
        } catch (err) {
          sessionsDb = snapSessions;
          shiftsDb = snapShifts;
          transfersDb = snapTransfers;
          movementsDb = snapMovements;
          throw err;
        }
      }),
      $queryRaw: jest.fn(async () => {
        receiptSeq++;
        return [{ currentSequence: receiptSeq }];
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CashService,
        SalesService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditService, useValue: mockAuditService },
        {
          provide: SettingsService,
          useValue: {
            getSetting: jest.fn(async () => null),
            setSetting: jest.fn(async () => ({})),
          },
        },
        {
          provide: BalanceSyncService,
          useValue: {
            syncClientBalances: jest.fn(async () => ({})),
          },
        },
      ],
    }).compile();

    cashService = module.get<CashService>(CashService);
    salesService = module.get<SalesService>(SalesService);
  });

  // =========================================================================
  // CP01, CP07, CP10, CP18: TRANSFERENCIA NORMAL EXITOSA ENTRE DOS CAJEROS
  // =========================================================================
  it('CP01 / CP07 / CP10 / CP18: Transferencia normal exitosa entre Cajero A y Cajero B sin cerrar la sesión de caja', async () => {
    // 1. Cajero A abre la sesión de caja con S/ 200
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 200,
      },
      userCajeroA,
    );

    expect(session.status).toBe(CashSessionStatus.OPEN);
    expect(session.currentResponsibleUserId).toBe(userCajeroA.id);
    expect(shiftsDb.length).toBe(1);
    expect(shiftsDb[0].status).toBe(CashShiftStatus.ACTIVE);

    // 2. Cajero A registra una venta de S/ 50 en efectivo
    const saleA = await salesService.createSale(
      {
        storeId: 'store-centro',
        items: [{ productId: 'prod-1', quantity: 1 }],
        payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
      },
      userCajeroA,
    );
    expect(saleA).toBeDefined();

    // 3. Cajero A solicita transferencia NORMAL a Cajero B (confirmando entrega)
    const transfer = await cashService.createCashTransfer(
      {
        cashSessionId: session.id,
        toUserId: userCajeroB.id,
        modality: CashTransferModality.NORMAL,
        reason: 'Cambio de turno',
      },
      userCajeroA,
    );

    expect(transfer.status).toBe(CashTransferStatus.PENDING);
    expect(transfer.deliveryConfirmedAt).toBeDefined();
    expect(transfer.expectedCashAmount).toBe(250); // 200 apertura + 50 venta

    // 4. CP10 & CP07: Cajero B realiza el arqueo de recepción sin diferencias (S/ 250) y confirma recepción
    const completed = await cashService.confirmReception(
      transfer.id,
      { countedCashAmount: 250 },
      userCajeroB,
    );

    expect(completed.status).toBe(CashTransferStatus.COMPLETED);
    expect(completed.differenceAmount).toBe(0);
    expect(completed.session.status).toBe(CashSessionStatus.OPEN); // RN13: La caja permanece abierta
    expect(completed.session.currentResponsibleUserId).toBe(userCajeroB.id);

    // El turno de A quedó TRANSFERRED y el turno de B quedó ACTIVE
    expect(shiftsDb.length).toBe(2);
    expect(shiftsDb[0].status).toBe(CashShiftStatus.TRANSFERRED);
    expect(shiftsDb[1].status).toBe(CashShiftStatus.ACTIVE);
    expect(shiftsDb[1].userId).toBe(userCajeroB.id);

    // 5. CP18: Cajero A ya no puede vender después de entregar la caja
    await expect(
      salesService.createSale(
        {
          storeId: 'store-centro',
          items: [{ productId: 'prod-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
        },
        userCajeroA,
      ),
    ).rejects.toThrow(ForbiddenException);

    // 6. CP07: Cajero B puede vender inmediatamente
    const saleB = await salesService.createSale(
      {
        storeId: 'store-centro',
        items: [{ productId: 'prod-1', quantity: 1 }],
        payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
      },
      userCajeroB,
    );
    expect(saleB).toBeDefined();
  });

  // =========================================================================
  // CP02, CP06, CP17: BLOQUEO DE VENTAS CUANDO LA CAJA PERTENECE A OTRO USUARIO
  // =========================================================================
  it('CP02 / CP06 / CP17: El cierre de sesión de usuario no cierra la caja y bloquea ventas de otro cajero hasta completar transferencia', async () => {
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 150,
      },
      userCajeroA,
    );

    // CP17 (RN05): Cajero A se retira, la sesión de caja sigue OPEN y asignada a Cajero A
    const checkSessionForB = await cashService.getCurrentSession(
      userCajeroB,
      'store-centro',
    );
    expect(checkSessionForB).toBeDefined();
    expect(checkSessionForB?.status).toBe(CashSessionStatus.OPEN);
    expect(checkSessionForB?.isAssignedToCurrentUser).toBe(false);
    expect(checkSessionForB?.currentResponsibleUserId).toBe(userCajeroA.id);

    // CP02 (RN04): Cajero B intenta registrar una venta sin transferencia completada -> bloqueado
    await expect(
      salesService.createSale(
        {
          storeId: 'store-centro',
          items: [{ productId: 'prod-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
        },
        userCajeroB,
      ),
    ).rejects.toThrow(ForbiddenException);

    // CP06 (RN27): Cajero B crea solicitud excepcional (queda PENDING), aún no le otorga permiso de venta
    const pendingTransfer = await cashService.createCashTransfer(
      {
        cashSessionId: session.id,
        modality: CashTransferModality.EXCEPTIONAL,
        reason: 'Salida de emergencia',
        observations: 'Cajero A tuvo que retirarse de urgencia médica',
      },
      userCajeroB,
    );
    expect(pendingTransfer.status).toBe(CashTransferStatus.PENDING);

    await expect(
      salesService.createSale(
        {
          storeId: 'store-centro',
          items: [{ productId: 'prod-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
        },
        userCajeroB,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  // =========================================================================
  // CP03, CP04, CP09, CP13: TRANSFERENCIA EXCEPCIONAL + CONSERVACIÓN DE VENTAS + CIERRE CONSOLIDADO
  // =========================================================================
  it('CP03 / CP04 / CP09 / CP13: Transferencia excepcional autorizada por Admin, conserva ventas de A y consolida al cierre definitivo', async () => {
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 200,
      },
      userCajeroA,
    );

    // Venta del Cajero A (S/ 50)
    await salesService.createSale(
      {
        storeId: 'store-centro',
        items: [{ productId: 'prod-1', quantity: 1 }],
        payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
      },
      userCajeroA,
    );

    // CP03: Cajero B solicita transferencia excepcional
    const transfer = await cashService.createCashTransfer(
      {
        cashSessionId: session.id,
        modality: CashTransferModality.EXCEPTIONAL,
        reason: 'Salida de emergencia',
        observations: 'El cajero anterior se retiró por emergencia familiar.',
      },
      userCajeroB,
    );

    // CP04: Administrador autoriza la transferencia excepcional con arqueo (S/ 250)
    const approved = await cashService.approveCashTransfer(
      transfer.id,
      { countedCashAmount: 250 },
      userAdmin,
    );
    expect(approved.status).toBe(CashTransferStatus.APPROVED);
    expect(approved.authorizedByUserId).toBe(userAdmin.id);

    // Cajero B confirma recepción
    const completed = await cashService.confirmReception(
      transfer.id,
      {},
      userCajeroB,
    );
    expect(completed.status).toBe(CashTransferStatus.COMPLETED);

    // Cajero B realiza una venta de S/ 100 (2 unidades)
    await salesService.createSale(
      {
        storeId: 'store-centro',
        items: [{ productId: 'prod-1', quantity: 2 }],
        payments: [{ method: SalePaymentMethod.CASH, amount: 100 }],
      },
      userCajeroB,
    );

    // CP09 (RN11): Verificar que las ventas conservaron su usuario y turno respectivos
    expect(salesDb.length).toBe(2);
    expect(salesDb[0].responsibleUserId).toBe(userCajeroA.id);
    expect(salesDb[0].cashShiftId).toBe(shiftsDb[0].id);
    expect(salesDb[1].responsibleUserId).toBe(userCajeroB.id);
    expect(salesDb[1].cashShiftId).toBe(shiftsDb[1].id);

    // CP13 (RN14): Cierre definitivo consolida operaciones de todos los turnos (200 + 50 + 100 = 350)
    const closed = await cashService.closeSession(
      session.id,
      { countedCashAmount: 350, notes: 'Cierre consolidado de 2 turnos' },
      userCajeroB,
    );
    expect(closed.status).toBe(CashSessionStatus.CLOSED);
    expect(closed.expectedCashAmount).toBe(350);
    expect(closed.differenceAmount).toBe(0);

    const sessionDetail = await cashService.getSessionById(session.id);
    expect(sessionDetail.consolidation.shiftsCount).toBe(2);
    expect(sessionDetail.consolidation.completedTransfersCount).toBe(1);
  });

  // =========================================================================
  // CP05: RECHAZO DE TRANSFERENCIA EXCEPCIONAL POR ADMINISTRADOR
  // =========================================================================
  it('CP05 (RN21): Una transferencia rechazada no modifica al responsable de la caja', async () => {
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 100,
      },
      userCajeroA,
    );

    const transfer = await cashService.createCashTransfer(
      {
        cashSessionId: session.id,
        modality: CashTransferModality.EXCEPTIONAL,
        reason: 'Ausencia imprevista',
        observations: 'Solicitud para asumir caja',
      },
      userCajeroB,
    );

    const rejected = await cashService.rejectCashTransfer(
      transfer.id,
      { rejectionReason: 'El cajero A ya regresó a su puesto' },
      userAdmin,
    );

    expect(rejected.status).toBe(CashTransferStatus.REJECTED);
    const updatedSession = await cashService.getSessionById(session.id);
    expect(updatedSession.currentResponsibleUserId).toBe(userCajeroA.id);
  });

  // =========================================================================
  // CP08, CP14, CP15, CP16, CP19, CP20: REGLAS DE VALIDACIÓN Y SEGURIDAD
  // =========================================================================
  it('CP08 (RN18): Bloquea doble solicitud pendiente simultánea sobre la misma sesión de caja', async () => {
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 100,
      },
      userCajeroA,
    );

    await cashService.createCashTransfer(
      {
        cashSessionId: session.id,
        modality: CashTransferModality.EXCEPTIONAL,
        reason: 'Salida de emergencia',
        observations: 'Primera solicitud activa',
      },
      userCajeroB,
    );

    await expect(
      cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Cambio de turno',
          observations: 'Segunda solicitud simultánea',
        },
        userCajeroB,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('CP11 (RN16, RN29): Arqueo con diferencia exige observación obligatoria y autorización administrativa', async () => {
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 200,
      },
      userCajeroA,
    );

    const transfer = await cashService.createCashTransfer(
      {
        cashSessionId: session.id,
        toUserId: userCajeroB.id,
        modality: CashTransferModality.NORMAL,
        reason: 'Cambio de turno',
      },
      userCajeroA,
    );

    // Sin observación cuando hay faltante (-10) -> rechaza con BadRequestException
    await expect(
      cashService.confirmReception(
        transfer.id,
        { countedCashAmount: 190 },
        userCajeroB,
      ),
    ).rejects.toThrow(BadRequestException);

    // Con observación pero sin autorización administrativa previa -> registra arqueo y exige aprobación Admin
    await expect(
      cashService.confirmReception(
        transfer.id,
        {
          countedCashAmount: 190,
          arqueoObservations: 'Faltante de S/ 10 al recibir de Cajero A',
        },
        userCajeroB,
      ),
    ).rejects.toThrow(ForbiddenException);

    // Admin autoriza la diferencia
    const approved = await cashService.approveCashTransfer(
      transfer.id,
      {
        countedCashAmount: 190,
        arqueoObservations: 'Autorizado con faltante atribuido al turno de A',
      },
      userAdmin,
    );
    expect(approved.status).toBe(CashTransferStatus.APPROVED);
    expect(approved.differenceAmount).toBe(-10);

    // Ahora Cajero B confirma recepción
    const completed = await cashService.confirmReception(
      transfer.id,
      {},
      userCajeroB,
    );
    expect(completed.status).toBe(CashTransferStatus.COMPLETED);
    expect(shiftsDb[0].differenceAmount.toString()).toBe('-10'); // RN29: atribuido al turno saliente
  });

  it('CP12 (RN17): Recepción excepcional sin arqueo registra incidencia pendiente de revisión', async () => {
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 300,
      },
      userCajeroA,
    );

    const transfer = await cashService.createCashTransfer(
      {
        cashSessionId: session.id,
        modality: CashTransferModality.EXCEPTIONAL,
        reason: 'Salida de emergencia',
        observations: 'Fila larga de clientes en mostrador',
      },
      userCajeroB,
    );

    const approved = await cashService.approveCashTransfer(
      transfer.id,
      {
        skipArqueo: true,
        noArqueoReason: 'Relevo inmediato por alta demanda, arqueo al cierre',
      },
      userAdmin,
    );

    expect(approved.withoutArqueo).toBe(true);
    expect(approved.pendingIncident).toBe(true);

    const completed = await cashService.confirmReception(
      transfer.id,
      {},
      userCajeroB,
    );
    expect(completed.status).toBe(CashTransferStatus.COMPLETED);
    expect(completed.pendingIncident).toBe(true);
  });

  it('CP14 (RN19) y CP15 (RN20): Impide transferir caja cerrada o transferir al mismo cajero activo', async () => {
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 100,
      },
      userCajeroA,
    );

    // CP15 (RN20): Transferir al mismo usuario activo
    await expect(
      cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          toUserId: userCajeroA.id,
          modality: CashTransferModality.NORMAL,
          reason: 'Cambio de turno',
        },
        userCajeroA,
      ),
    ).rejects.toThrow(BadRequestException);

    // Cerrar la caja
    await cashService.closeSession(
      session.id,
      { countedCashAmount: 100 },
      userCajeroA,
    );

    // CP14 (RN19): Intentar transferir una caja cerrada
    await expect(
      cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          toUserId: userCajeroB.id,
          modality: CashTransferModality.NORMAL,
          reason: 'Cambio de turno',
        },
        userCajeroB,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('CP16 (RN30), CP19 (RN06/RN24) y CP20 (RN28): Impide autorización sin rol Admin, impide doble aprobación/completado y permite consultar historial', async () => {
    const session = await cashService.openSession(
      {
        cashRegisterId: 'reg-01',
        storeId: 'store-centro',
        openingCashAmount: 100,
      },
      userCajeroA,
    );

    const transfer = await cashService.createCashTransfer(
      {
        cashSessionId: session.id,
        modality: CashTransferModality.EXCEPTIONAL,
        reason: 'Ausencia imprevista',
        observations: 'Cajero ausente',
      },
      userCajeroB,
    );

    // CP19: Cajero intenta aprobar transferencia -> ForbiddenException
    await expect(
      cashService.approveCashTransfer(
        transfer.id,
        { countedCashAmount: 100 },
        userCajeroB,
      ),
    ).rejects.toThrow(ForbiddenException);

    // Admin aprueba
    await cashService.approveCashTransfer(
      transfer.id,
      { countedCashAmount: 100 },
      userAdmin,
    );

    // CP16: Segundo intento de aprobar -> ConflictException
    await expect(
      cashService.approveCashTransfer(
        transfer.id,
        { countedCashAmount: 100 },
        userAdmin,
      ),
    ).rejects.toThrow(ConflictException);

    // Cajero B confirma recepción
    await cashService.confirmReception(transfer.id, {}, userCajeroB);

    // CP16: Segundo intento de confirmar recepción -> ConflictException
    await expect(
      cashService.confirmReception(transfer.id, {}, userCajeroB),
    ).rejects.toThrow(ConflictException);

    // CP20: Consulta del historial completo de transferencias
    const history = await cashService.getCashTransfersHistory({}, userAdmin);
    expect(history.items.length).toBe(1);
    expect(history.items[0].status).toBe(CashTransferStatus.COMPLETED);
  });

  describe('Flujo de Aprobación de Transferencia de Caja de Extremo a Extremo (Requerimientos A-K)', () => {
    it('A-F: Flujo completo de solicitud PENDING, visualización, aprobación, cambio de responsable operativo sin modificar openedBy y habilitación de ventas', async () => {
      // 1. Apertura de caja por Cajero A
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );
      expect(session.openedByUserId).toBe(userCajeroA.id);
      expect(session.currentResponsibleUserId).toBe(userCajeroA.id);

      // A. Crear solicitud PENDING por Cajero B
      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Salida de emergencia',
          observations: 'Cajero A tuvo que retirarse',
        },
        userCajeroB,
      );
      expect(transfer.status).toBe(CashTransferStatus.PENDING);
      expect(transfer.fromUserId).toBe(userCajeroA.id);
      expect(transfer.toUserId).toBe(userCajeroB.id);
      expect(transfer.requestedByUserId).toBe(userCajeroB.id);

      // B. Administrador ve pendiente en la bandeja
      const pendingTransfers = await cashService.getCashTransfers(
        { status: CashTransferStatus.PENDING },
        userAdmin,
      );
      expect(pendingTransfers.items.length).toBe(1);
      expect(pendingTransfers.items[0].id).toBe(transfer.id);
      expect(pendingTransfers.items[0].status).toBe(CashTransferStatus.PENDING);

      // C. Administrador aprueba
      const approved = await cashService.approveCashTransfer(
        transfer.id,
        { observations: 'Aprobado por administración' },
        userAdmin,
      );
      expect(approved.status).toBe(CashTransferStatus.APPROVED);
      expect(approved.authorizedByUserId).toBe(userAdmin.id);
      expect(approved.approvedBy).toBeDefined();
      expect(approved.approvedAt).toBeDefined();

      // D. Responsable operativo cambia a Cajero B
      const updatedSession = await cashService.getSessionById(session.id);
      expect(updatedSession.currentResponsibleUserId).toBe(userCajeroB.id);

      // E. openedBy no cambia (permanece Cajero A)
      expect(updatedSession.openedByUserId).toBe(userCajeroA.id);

      // F. Usuario solicitante (Cajero B) puede operar la caja directamente
      const saleResult = await salesService.createSale(
        {
          storeId: 'store-centro',
          cashSessionId: session.id,
          items: [{ productId: 'prod-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
        } as any,
        userCajeroB,
      );
      expect(saleResult).toBeDefined();
      expect(saleResult.total).toBe(50);
    });

    it('G: Rechazo no modifica CashSession y registra motivo y autor en AuditLog', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 150,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Otro',
          observations: 'Solicitud no procedente',
        },
        userCajeroB,
      );

      const rejected = await cashService.rejectCashTransfer(
        transfer.id,
        { rejectionReason: 'No autorizado por horario' },
        userAdmin,
      );

      expect(rejected.status).toBe(CashTransferStatus.REJECTED);
      expect(rejected.rejectionReason).toBe('No autorizado por horario');

      // CashSession no se modifica
      const currentSession = await cashService.getSessionById(session.id);
      expect(currentSession.currentResponsibleUserId).toBe(userCajeroA.id);
      expect(currentSession.openedByUserId).toBe(userCajeroA.id);
      expect(currentSession.status).toBe(CashSessionStatus.OPEN);

      // Verifica log de auditoría
      expect(mockAuditService.logAudit).toHaveBeenCalledWith(
        userAdmin.id,
        userAdmin.name,
        userAdmin.role,
        'CASH_TRANSFER_REJECTED',
        expect.stringContaining('RECHAZADA'),
        rejected.id,
      );
    });

    it('H: Solicitud duplicada es rechazada con mensaje exacto', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Salida de emergencia',
          observations: 'Primera solicitud',
        },
        userCajeroB,
      );

      // Intento de crear otra solicitud PENDING por el mismo usuario
      await expect(
        cashService.createCashTransfer(
          {
            cashSessionId: session.id,
            modality: CashTransferModality.EXCEPTIONAL,
            reason: 'Salida de emergencia',
            observations: 'Segunda solicitud duplicada',
          },
          userCajeroB,
        ),
      ).rejects.toThrow('Ya existe una solicitud de transferencia pendiente.');
    });

    it('I: Doble aprobación protegida por concurrencia', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Salida de emergencia',
          observations: 'Solicitud para prueba de concurrencia',
        },
        userCajeroB,
      );

      // Primera aprobación tiene éxito
      await cashService.approveCashTransfer(transfer.id, {}, userAdmin);

      // Segunda aprobación por otro administrador es rechazada
      const otherAdmin = {
        id: 'usr-admin-2',
        name: 'Segundo Admin',
        role: 'Administrador',
      };
      await expect(
        cashService.approveCashTransfer(transfer.id, {}, otherAdmin),
      ).rejects.toThrow('Esta solicitud ya fue procesada.');
    });

    it('J: Sesión cerrada no puede transferirse', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Salida de emergencia',
          observations: 'Solicitud previa al cierre',
        },
        userCajeroB,
      );

      // Cierre de caja
      await cashService.closeSession(
        session.id,
        { countedCashAmount: 100 },
        userCajeroA,
      );

      // Intento de aprobar sobre sesión ya cerrada
      await expect(
        cashService.approveCashTransfer(transfer.id, {}, userAdmin),
      ).rejects.toThrow('La caja ya no se encuentra abierta.');
    });

    it('K: Usuario sin permiso no puede aprobar, pero usuario con CAJA_APROBAR_TRANSFERENCIAS sí puede', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Salida de emergencia',
          observations: 'Solicitud para prueba de permisos',
        },
        userCajeroB,
      );

      // Usuario cajero sin permisos de aprobación
      const cajeroSinPermiso = {
        id: 'usr-cajero-sin-permiso',
        name: 'Cajero Normal',
        role: 'Cajero',
        permissions: ['cash.open', 'cash.close'],
      };
      await expect(
        cashService.approveCashTransfer(transfer.id, {}, cajeroSinPermiso),
      ).rejects.toThrow(ForbiddenException);

      // Usuario con permiso expreso CAJA_APROBAR_TRANSFERENCIAS
      const supervisorConPermiso = {
        id: 'usr-supervisor',
        name: 'Supervisor Tienda',
        role: 'Supervisor',
        permissions: ['CAJA_APROBAR_TRANSFERENCIAS'],
      };
      const approvedBySupervisor = await cashService.approveCashTransfer(
        transfer.id,
        {},
        supervisorConPermiso,
      );
      expect(approvedBySupervisor.status).toBe(CashTransferStatus.APPROVED);
      expect(approvedBySupervisor.authorizedByUserId).toBe(supervisorConPermiso.id);
    });
  });

  describe('Suite de Pruebas de Regresión y Robustez del Flujo de Aprobación (Puntos A a L + Escenario Carlos Mendoza y Alexander)', () => {
    it('Punto A: Aprobación normal no genera PrismaClientValidationError, actualiza a APPROVED y asigna aprobador', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 200,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.NORMAL,
          reason: 'Cambio de turno planificado',
          observations: 'Relevo 14:00',
        },
        userCajeroB,
      );

      const approved = await cashService.approveCashTransfer(
        transfer.id,
        {
          countedCashAmount: 200,
          arqueoObservations: 'Arqueo conforme',
        },
        userAdmin,
      );

      expect(approved.status).toBe(CashTransferStatus.APPROVED);
      expect(approved.authorizedByUserId).toBe(userAdmin.id);
      expect(approved.approvedBy?.name || approved.approvedBy).toBe(userAdmin.name);
      expect(approved.approvedAt).toBeDefined();
    });

    it('Punto B: Aprobación con skipArqueo: true y noArqueoReason registra incidencia sin diferencia ficticia', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 150,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Salida de emergencia',
          observations: 'Urgencia médica',
        },
        userCajeroB,
      );

      const approved = await cashService.approveCashTransfer(
        transfer.id,
        {
          skipArqueo: true,
          noArqueoReason: 'Cajero titular evacuado por paramédicos',
        },
        userAdmin,
      );

      expect(approved.status).toBe(CashTransferStatus.APPROVED);
      expect(approved.withoutArqueo).toBe(true);
      expect(approved.pendingIncident).toBe(true);
      expect(approved.noArqueoReason).toBe('Cajero titular evacuado por paramédicos');
      expect(approved.differenceAmount).toBeNull();

      // Verificar que el subturno saliente no tiene diferencias ficticias
      const shifts = shiftsDb.filter((s) => s.cashSessionId === session.id);
      const outgoingShift = shifts.find((s) => s.status === CashShiftStatus.TRANSFERRED);
      expect(outgoingShift).toBeDefined();
      expect(outgoingShift.differenceAmount).toBeNull();
      expect(outgoingShift.countedBalance).toBeNull();
    });

    it('Punto C: Aprobación con skipArqueo: true sin motivo arroja BadRequestException y no altera el turno', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Salida de emergencia',
          observations: 'Sin arqueo',
        },
        userCajeroB,
      );

      await expect(
        cashService.approveCashTransfer(
          transfer.id,
          {
            skipArqueo: true,
            noArqueoReason: '   ', // Motivo vacío/en blanco
          },
          userAdmin,
        ),
      ).rejects.toThrow(BadRequestException);

      // Verificar que la solicitud sigue PENDING
      const trDb = transfersDb.find((t) => t.id === transfer.id);
      expect(trDb.status).toBe(CashTransferStatus.PENDING);

      // Verificar que el responsable sigue siendo Cajero A
      const sesDb = sessionsDb.find((s) => s.id === session.id);
      expect(sesDb.currentResponsibleUserId).toBe(userCajeroA.id);
    });

    it('Punto D y E: Preserva openedByUserId original y reasigna responsabilidad operativa a toUserId', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 300,
        },
        userCarlosMendoza,
      );

      expect(session.openedByUserId).toBe(userCarlosMendoza.id);
      expect(session.currentResponsibleUserId).toBe(userCarlosMendoza.id);

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Corte de energía / cambio de personal',
          observations: 'Relevo por corte de energía',
        },
        userAlexander,
      );

      await cashService.approveCashTransfer(
        transfer.id,
        {
          skipArqueo: true,
          noArqueoReason: 'Cambio operativo forzoso',
        },
        userAdmin,
      );

      const updated = await cashService.getSessionById(session.id);
      // D: openedBy no se sobrescribe
      expect(updated.openedByUserId).toBe(userCarlosMendoza.id);
      expect(updated.openedByUser?.name).toBe('Carlos Mendoza');

      // E: currentResponsibleUserId cambia a Alexander
      expect(updated.currentResponsibleUserId).toBe(userAlexander.id);
      expect(updated.currentResponsibleUser?.name).toBe('Alexander');
    });

    it('Punto F, H e I: CashSession permanece OPEN sin closedAt y CashShift transiciona con enums válidos', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 120,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.NORMAL,
          reason: 'Relevo',
        },
        userCajeroB,
      );

      await cashService.approveCashTransfer(
        transfer.id,
        {
          countedCashAmount: 120,
        },
        userAdmin,
      );

      const currentSession = await cashService.getSessionById(session.id);
      // F: status permanece OPEN
      expect(currentSession.status).toBe(CashSessionStatus.OPEN);

      // H: no existe closedAt ni closedByUserId en la sesión
      expect(currentSession.closedAt).toBeFalsy();
      expect(currentSession.closedByUserId).toBeFalsy();

      // I: los turnos de caja utilizan únicamente enums válidos (TRANSFERRED y ACTIVE)
      const shifts = shiftsDb.filter((s) => s.cashSessionId === session.id);
      expect(shifts.length).toBe(2);

      const oldShift = shifts.find((s) => s.userId === userCajeroA.id);
      expect(oldShift.status).toBe(CashShiftStatus.TRANSFERRED);
      expect(oldShift.endedAt).toBeDefined();

      const newShift = shifts.find((s) => s.userId === userCajeroB.id);
      expect(newShift.status).toBe(CashShiftStatus.ACTIVE);
      expect(newShift.endedAt).toBeFalsy();
      expect(newShift.receivedBalance).toBeDefined();
    });

    it('Punto G: La entidad CashTransfer queda en estado APPROVED', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Otro',
          observations: 'Justificación excepcional',
        },
        userCajeroB,
      );

      const result = await cashService.approveCashTransfer(
        transfer.id,
        {
          skipArqueo: true,
          noArqueoReason: 'Aprobación justificada',
        },
        userAdmin,
      );

      expect(result.status).toBe(CashTransferStatus.APPROVED);
    });

    it('Punto J: Concurrencia prevenida - segunda aprobación responde 409 Conflict', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Urgencia',
          observations: 'Urgencia médica repentina',
        },
        userCajeroB,
      );

      // Primera aprobación tiene éxito
      await cashService.approveCashTransfer(
        transfer.id,
        { skipArqueo: true, noArqueoReason: 'Primera aprobación' },
        userAdmin,
      );

      // Segunda aprobación concurrentemente intenta aprobar
      await expect(
        cashService.approveCashTransfer(
          transfer.id,
          { skipArqueo: true, noArqueoReason: 'Segunda aprobación simultánea' },
          userAdmin,
        ),
      ).rejects.toThrow(new ConflictException('Esta solicitud ya fue procesada.'));
    });

    it('Punto K: Intento de aprobar en sesión cerrada arroja BadRequestException', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Urgencia',
          observations: 'Urgencia antes de cierre',
        },
        userCajeroB,
      );

      // Cierre de caja previo
      await cashService.closeSession(
        session.id,
        { countedCashAmount: 100 },
        userCajeroA,
      );

      await expect(
        cashService.approveCashTransfer(
          transfer.id,
          { skipArqueo: true, noArqueoReason: 'Intento con caja cerrada' },
          userAdmin,
        ),
      ).rejects.toThrow(new BadRequestException('La caja ya no se encuentra abierta.'));
    });

    it('Punto L: Rollback transaccional ante error durante la transacción', async () => {
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
        },
        userCajeroA,
      );

      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Falla simulada',
          observations: 'Observaciones para rollback test',
        },
        userCajeroB,
      );

      // Simulamos que el AuditService falla con un error no controlado
      mockAuditService.logAudit.mockImplementationOnce(() => {
        throw new Error('Database connection lost during audit');
      });

      await expect(
        cashService.approveCashTransfer(
          transfer.id,
          { skipArqueo: true, noArqueoReason: 'Prueba de rollback' },
          userAdmin,
        ),
      ).rejects.toThrow('Database connection lost during audit');

      // Verificar que el estado no quedó corrupto:
      // Solicitud sigue PENDING
      const tr = transfersDb.find((t) => t.id === transfer.id);
      expect(tr.status).toBe(CashTransferStatus.PENDING);

      // Responsable sigue siendo Cajero A
      const ses = sessionsDb.find((s) => s.id === session.id);
      expect(ses.currentResponsibleUserId).toBe(userCajeroA.id);

      // No se creó un segundo subturno
      const shifts = shiftsDb.filter((s) => s.cashSessionId === session.id);
      expect(shifts.length).toBe(1);
      expect(shifts[0].status).toBe(CashShiftStatus.ACTIVE);
    });

    it('Escenario Específico de Regresión: Carlos Mendoza abre caja, Alexander solicita transferencia excepcional con skipArqueo: true y motivo, Administrador aprueba y Alexander puede vender', async () => {
      // 1. Carlos Mendoza abre la caja
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 150,
        },
        userCarlosMendoza,
      );

      expect(session.openedByUserId).toBe(userCarlosMendoza.id);
      expect(session.currentResponsibleUserId).toBe(userCarlosMendoza.id);
      expect(session.status).toBe(CashSessionStatus.OPEN);

      // 2. Alexander solicita operar la caja con modalidad Excepcional
      const transfer = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          modality: CashTransferModality.EXCEPTIONAL,
          reason: 'Salida de emergencia',
          observations: 'Carlos Mendoza tuvo que retirarse por urgencia médica',
        },
        userAlexander,
      );

      expect(transfer.status).toBe(CashTransferStatus.PENDING);
      expect(transfer.fromUserId).toBe(userCarlosMendoza.id);
      expect(transfer.toUserId).toBe(userAlexander.id);

      // 3. Administrador aprueba con skipArqueo = true y noArqueoReason
      const approved = await cashService.approveCashTransfer(
        transfer.id,
        {
          skipArqueo: true,
          noArqueoReason: 'Cajero saliente tuvo emergencia médica',
          observations: 'Aprobación autorizada por Gerencia de Tienda',
        },
        userAdmin,
      );

      // Verificaciones clave de la transferencia:
      expect(approved.status).toBe(CashTransferStatus.APPROVED);
      expect(approved.withoutArqueo).toBe(true);
      expect(approved.pendingIncident).toBe(true);
      expect(approved.noArqueoReason).toBe('Cajero saliente tuvo emergencia médica');
      expect(approved.authorizedByUserId).toBe(userAdmin.id);
      expect(approved.approvedBy?.name || approved.approvedBy).toBe(userAdmin.name);
      expect(approved.approvedAt).toBeDefined();

      // Verificaciones clave de la sesión:
      const updatedSession = await cashService.getSessionById(session.id);
      expect(updatedSession.status).toBe(CashSessionStatus.OPEN);
      expect(updatedSession.closedAt).toBeFalsy();
      // NO se falsifica el histórico de apertura
      expect(updatedSession.openedByUserId).toBe(userCarlosMendoza.id);
      // El nuevo responsable operativo es Alexander
      expect(updatedSession.currentResponsibleUserId).toBe(userAlexander.id);

      // 4. Alexander ahora puede operar la caja y realizar una venta sin impedimentos
      const sale = await salesService.createSale(
        {
          storeId: 'store-centro',
          cashSessionId: session.id,
          items: [{ productId: 'prod-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
        } as any,
        userAlexander,
      );

      expect(sale).toBeDefined();
      expect(sale.total).toBe(50);
      expect(sale.cashSessionId).toBe(session.id);
    });

    it('Escenario Específico Relevo Inverso: Alexander transfiere caja CAJA 001 de regreso a Carlos Mendoza (#TRF-000002), Carlos confirma recepción y opera de inmediato', async () => {
      // 1. Carlos Mendoza abrió la caja originalmente (openedByUserId: Carlos)
      const session = await cashService.openSession(
        {
          cashRegisterId: 'reg-01',
          storeId: 'store-centro',
          openingCashAmount: 100,
          notes: 'Apertura original Carlos',
        },
        userCarlosMendoza,
      );

      // Simular que actualmente Alexander tiene la responsabilidad operativa (vía transferencia previa)
      const sesInDb = sessionsDb.find((s) => s.id === session.id);
      sesInDb.currentResponsibleUserId = userAlexander.id;

      // Crear turno activo para Alexander
      const alexShift = {
        id: `shift-${shiftsDb.length + 1}`,
        businessId: 'default',
        cashSessionId: session.id,
        cashRegisterId: session.cashRegisterId,
        storeId: session.storeId,
        userId: userAlexander.id,
        shiftNumber: 2,
        startedAt: new Date(),
        receivedBalance: new Prisma.Decimal(100),
        status: CashShiftStatus.ACTIVE,
        notes: 'Turno de Alexander',
      };
      shiftsDb.push(alexShift);
      sesInDb.activeShiftId = alexShift.id;

      // 2. Alexander solicita transferir la caja de regreso a Carlos (#TRF-000002)
      const trf2 = await cashService.createCashTransfer(
        {
          cashSessionId: session.id,
          cashRegisterId: session.cashRegisterId,
          toUserId: userCarlosMendoza.id,
          modality: CashTransferModality.NORMAL,
          reason: 'Fin de turno de Alexander',
          confirmDeliveryNow: true,
        },
        userAlexander,
      );

      expect(trf2.status).toBe(CashTransferStatus.PENDING);
      expect(trf2.fromUserId).toBe(userAlexander.id);
      expect(trf2.toUserId).toBe(userCarlosMendoza.id);

      // Mientras está PENDING, Alexander sigue siendo el responsable operativo
      const pendingSession = await cashService.getSessionById(session.id);
      expect(pendingSession.currentResponsibleUserId).toBe(userAlexander.id);
      expect(pendingSession.openedByUserId).toBe(userCarlosMendoza.id);

      // Carlos intenta vender mientras está PENDING -> debe ser bloqueado con ForbiddenException
      await expect(
        salesService.createSale(
          {
            storeId: 'store-centro',
            cashSessionId: session.id,
            items: [{ productId: 'prod-1', quantity: 1 }],
            payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
          } as any,
          userCarlosMendoza,
        ),
      ).rejects.toThrow(ForbiddenException);

      // 3. Carlos Mendoza confirma la recepción (conteo de S/ 100)
      const completedTrf = await cashService.confirmReception(
        trf2.id,
        {
          countedCashAmount: 100,
        },
        userCarlosMendoza,
      );

      expect(completedTrf.status).toBe(CashTransferStatus.COMPLETED);

      // Verificaciones clave de la sesión tras completar:
      const updatedSession = await cashService.getSessionById(session.id);
      expect(updatedSession.status).toBe(CashSessionStatus.OPEN);
      // Fuente única de verdad: el responsable actual es Carlos Mendoza
      expect(updatedSession.currentResponsibleUserId).toBe(userCarlosMendoza.id);
      // El histórico de apertura jamás se altera: openedByUserId sigue siendo Carlos Mendoza
      expect(updatedSession.openedByUserId).toBe(userCarlosMendoza.id);

      // 4. Carlos Mendoza ahora puede vender de inmediato sin bloqueos
      const saleCarlos = await salesService.createSale(
        {
          storeId: 'store-centro',
          cashSessionId: session.id,
          items: [{ productId: 'prod-1', quantity: 1 }],
          payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
        } as any,
        userCarlosMendoza,
      );

      expect(saleCarlos).toBeDefined();
      expect(saleCarlos.total).toBe(50);
      expect(saleCarlos.cashSessionId).toBe(session.id);

      // 5. Alexander ya NO es el responsable y si intenta vender debe ser bloqueado
      await expect(
        salesService.createSale(
          {
            storeId: 'store-centro',
            cashSessionId: session.id,
            items: [{ productId: 'prod-1', quantity: 1 }],
            payments: [{ method: SalePaymentMethod.CASH, amount: 50 }],
          } as any,
          userAlexander,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    describe('Operatividad de Ingreso y Retiro de Efectivo según Responsable Operativo Actual (Sección 16: Tests A - G)', () => {
      let session: any;

      beforeEach(async () => {
        // Carlos Mendoza abre la sesión
        session = await cashService.openSession(
          {
            cashRegisterId: 'reg-01',
            storeId: 'store-centro',
            openingCashAmount: 100,
            notes: 'Apertura original Carlos',
          },
          userCarlosMendoza,
        );
      });

      it('A. currentOperator (Alexander) puede registrar CASH_IN tras transferencia completada', async () => {
        // Transferir caja de Carlos a Alexander
        const trf = await cashService.createCashTransfer(
          {
            cashSessionId: session.id,
            cashRegisterId: session.cashRegisterId,
            toUserId: userAlexander.id,
            modality: CashTransferModality.NORMAL,
            reason: 'Relevo a Alexander',
            confirmDeliveryNow: true,
          },
          userCarlosMendoza,
        );

        await cashService.confirmReception(
          trf.id,
          { countedCashAmount: 100 },
          userAlexander,
        );

        // Alexander registra ingreso manual de efectivo
        const movementRes = await cashService.addManualMovement(
          session.id,
          {
            type: 'CASH_IN',
            amount: 50,
            reason: 'Sencillo para cambio',
          },
          userAlexander,
        );

        expect(movementRes.movement).toBeDefined();
        expect(movementRes.movement.type).toBe('CASH_IN');
        expect(movementRes.movement.createdByUserId).toBe(userAlexander.id);
        expect(Number(movementRes.movement.amount)).toBe(50);
      });

      it('B. currentOperator (Alexander) puede registrar CASH_OUT tras transferencia completada', async () => {
        // Transferir caja de Carlos a Alexander
        const trf = await cashService.createCashTransfer(
          {
            cashSessionId: session.id,
            cashRegisterId: session.cashRegisterId,
            toUserId: userAlexander.id,
            modality: CashTransferModality.NORMAL,
            reason: 'Relevo a Alexander',
            confirmDeliveryNow: true,
          },
          userCarlosMendoza,
        );

        await cashService.confirmReception(
          trf.id,
          { countedCashAmount: 100 },
          userAlexander,
        );

        // Alexander registra retiro manual de efectivo
        const movementRes = await cashService.addManualMovement(
          session.id,
          {
            type: 'CASH_OUT',
            amount: 25,
            reason: 'Pago de flete delivery',
          },
          userAlexander,
        );

        expect(movementRes.movement).toBeDefined();
        expect(movementRes.movement.type).toBe('CASH_OUT');
        expect(movementRes.movement.createdByUserId).toBe(userAlexander.id);
        expect(Number(movementRes.movement.amount)).toBe(-25);
      });

      it('C. openedBy (Carlos) ya no puede operar si no es currentOperator (lanza 403 Forbidden)', async () => {
        // Transferir caja de Carlos a Alexander
        const trf = await cashService.createCashTransfer(
          {
            cashSessionId: session.id,
            cashRegisterId: session.cashRegisterId,
            toUserId: userAlexander.id,
            modality: CashTransferModality.NORMAL,
            reason: 'Relevo a Alexander',
            confirmDeliveryNow: true,
          },
          userCarlosMendoza,
        );

        await cashService.confirmReception(
          trf.id,
          { countedCashAmount: 100 },
          userAlexander,
        );

        // Carlos (quien abrió originalmente pero ya no es el responsable actual) intenta registrar movimiento
        await expect(
          cashService.addManualMovement(
            session.id,
            {
              type: 'CASH_IN',
              amount: 20,
              reason: 'Intento no autorizado de Carlos',
            },
            userCarlosMendoza,
          ),
        ).rejects.toThrow(
          new ForbiddenException('No eres el responsable operativo actual de esta caja.'),
        );
      });

      it('D. Tercer usuario no asignado (Pedro Cajero A) no puede operar (lanza 403 Forbidden)', async () => {
        // Transferir caja de Carlos a Alexander
        const trf = await cashService.createCashTransfer(
          {
            cashSessionId: session.id,
            cashRegisterId: session.cashRegisterId,
            toUserId: userAlexander.id,
            modality: CashTransferModality.NORMAL,
            reason: 'Relevo a Alexander',
            confirmDeliveryNow: true,
          },
          userCarlosMendoza,
        );

        await cashService.confirmReception(
          trf.id,
          { countedCashAmount: 100 },
          userAlexander,
        );

        // Pedro Cajero A con permisos intenta operar
        const pedroConPermisos = {
          ...userCajeroA,
          permissions: ['cash.cash_in', 'cash.cash_out'],
        };

        await expect(
          cashService.addManualMovement(
            session.id,
            {
              type: 'CASH_IN',
              amount: 15,
              reason: 'Intento de tercero ajeno',
            },
            pedroConPermisos,
          ),
        ).rejects.toThrow(
          new ForbiddenException('No eres el responsable operativo actual de esta caja.'),
        );
      });

      it('E. Sesión cerrada rechaza movimiento (lanza 400 BadRequestException)', async () => {
        // Cerrar sesión
        await cashService.closeSession(
          session.id,
          { countedCashAmount: 100 },
          userCarlosMendoza,
        );

        await expect(
          cashService.addManualMovement(
            session.id,
            {
              type: 'CASH_IN',
              amount: 50,
              reason: 'Intento en sesión cerrada',
            },
            userCarlosMendoza,
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it('F. Transferencia PENDING mantiene operador anterior (Carlos opera, Alexander es bloqueado)', async () => {
        // Solicitar transferencia a Alexander (queda en PENDING)
        await cashService.createCashTransfer(
          {
            cashSessionId: session.id,
            cashRegisterId: session.cashRegisterId,
            toUserId: userAlexander.id,
            modality: CashTransferModality.NORMAL,
            reason: 'Relevo pendiente',
            confirmDeliveryNow: true,
          },
          userCarlosMendoza,
        );

        // Durante PENDING, Carlos aún es el responsable y puede operar
        const movCarlos = await cashService.addManualMovement(
          session.id,
          {
            type: 'CASH_IN',
            amount: 30,
            reason: 'Ingreso mientras transferencia está pendiente',
          },
          userCarlosMendoza,
        );
        expect(movCarlos.movement).toBeDefined();

        // Alexander NO puede operar aún
        await expect(
          cashService.addManualMovement(
            session.id,
            {
              type: 'CASH_IN',
              amount: 30,
              reason: 'Ingreso antes de confirmar recepción',
            },
            userAlexander,
          ),
        ).rejects.toThrow(
          new ForbiddenException('No eres el responsable operativo actual de esta caja.'),
        );
      });

      it('G. Transferencia COMPLETED habilita nuevo operador (Alexander opera, Carlos queda bloqueado)', async () => {
        const trf = await cashService.createCashTransfer(
          {
            cashSessionId: session.id,
            cashRegisterId: session.cashRegisterId,
            toUserId: userAlexander.id,
            modality: CashTransferModality.NORMAL,
            reason: 'Relevo completo',
            confirmDeliveryNow: true,
          },
          userCarlosMendoza,
        );

        // Completar transferencia
        await cashService.confirmReception(
          trf.id,
          { countedCashAmount: 100 },
          userAlexander,
        );

        // Alexander (nuevo operador) opera con éxito
        const movAlexander = await cashService.addManualMovement(
          session.id,
          {
            type: 'CASH_OUT',
            amount: 10,
            reason: 'Retiro post transferencia',
          },
          userAlexander,
        );
        expect(movAlexander.movement).toBeDefined();
        expect(movAlexander.movement.createdByUserId).toBe(userAlexander.id);

        // Carlos (anterior operador) queda bloqueado
        await expect(
          cashService.addManualMovement(
            session.id,
            {
              type: 'CASH_OUT',
              amount: 10,
              reason: 'Retiro Carlos post transferencia',
            },
            userCarlosMendoza,
          ),
        ).rejects.toThrow(
          new ForbiddenException('No eres el responsable operativo actual de esta caja.'),
        );
      });
    });
  });
});
