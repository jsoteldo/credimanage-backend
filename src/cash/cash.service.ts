import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import {
  CreateCashRegisterDto,
  UpdateCashRegisterDto,
  OpenCashSessionDto,
  CloseCashSessionDto,
  CreateCashMovementDto,
  ReceiptConfigDto,
  GetCashSessionsQueryDto,
  GetCashMovementsQueryDto,
  CreateCashTransferDto,
  ConfirmDeliveryCashTransferDto,
  ApproveCashTransferDto,
  RejectCashTransferDto,
  CancelCashTransferDto,
  ConfirmReceptionCashTransferDto,
  ResolveTransferIncidentDto,
  GetCashTransfersQueryDto,
} from './cash.dto';
import {
  CashRegisterStatus,
  CashSessionStatus,
  CashMovementType,
  SalePaymentMethod,
  CashShiftStatus,
  CashTransferModality,
  CashTransferStatus,
  Prisma,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

export const DEFAULT_RECEIPT_CONFIG = {
  businessName: 'CrediManage Comercial',
  secondaryText: 'Venta de Ropa, Calzado y Accesorios',
  address: 'Av. Principal 123 - Centro Comercial',
  phone: '987 654 321',
  footerMessage: '¡Gracias por su preferencia! Conserve su boleta.',
  paperWidth: '80mm',
  showLogo: false,
  showProductCode: true,
  showCustomer: true,
  showCashier: true,
  showStore: true,
  showPaymentMethods: true,
  series: 'B001',
};

@Injectable()
export class CashService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private settingsService: SettingsService,
  ) { }

  // =========================================================================
  // CAJAS (CASH REGISTERS)
  // =========================================================================

  async createCashRegister(
    dto: CreateCashRegisterDto,
    user: any,
    businessId = 'default',
  ) {
    const store = await this.prisma.location.findFirst({
      where: { id: dto.storeId, businessId, active: true },
    });
    if (!store) {
      throw new NotFoundException('La tienda especificada no existe o está inactiva');
    }

    const existingCode = await this.prisma.cashRegister.findUnique({
      where: {
        storeId_code: {
          storeId: dto.storeId,
          code: dto.code.trim().toUpperCase(),
        },
      },
    });
    if (existingCode) {
      throw new ConflictException(
        `Ya existe una caja con el código "${dto.code}" en esta tienda`,
      );
    }

    const register = await this.prisma.cashRegister.create({
      data: {
        businessId,
        storeId: dto.storeId,
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        status: dto.status || CashRegisterStatus.ACTIVE,
      },
      include: {
        store: { select: { id: true, name: true, code: true } },
      },
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Usuario',
      user.role || 'Administrador',
      'CAJA_CREADA',
      `Caja ${register.name} (${register.code}) creada en tienda ${store.name}`,
      register.id,
    );

    return register;
  }

  async getCashRegisters(storeId?: string, businessId = 'default') {
    const where: Prisma.CashRegisterWhereInput = { businessId };
    if (storeId) {
      where.storeId = storeId;
    }

    const registers = await this.prisma.cashRegister.findMany({
      where,
      include: {
        store: { select: { id: true, name: true, code: true } },
        sessions: {
          where: { status: CashSessionStatus.OPEN },
          include: {
            openedByUser: { select: { id: true, name: true, email: true } },
            currentResponsibleUser: { select: { id: true, name: true, email: true } },
          },
          take: 1,
        },
      },
      orderBy: [{ store: { name: 'asc' } }, { code: 'asc' }],
    });

    return registers.map((reg: any) => {
      const activeSession = reg.sessions?.[0] || null;
      return {
        ...reg,
        activeSession: activeSession
          ? {
            ...this.sanitizeSession(activeSession),
            currentResponsibleUserId:
              activeSession.currentResponsibleUserId || activeSession.openedByUserId,
            currentResponsibleUser:
              activeSession.currentResponsibleUser || activeSession.openedByUser || null,
          }
          : null,
      };
    });
  }

  async updateCashRegister(
    id: string,
    dto: UpdateCashRegisterDto,
    user: any,
    businessId = 'default',
  ) {
    const register = await this.prisma.cashRegister.findUnique({
      where: { id },
      include: { store: true },
    });
    if (!register || register.businessId !== businessId) {
      throw new NotFoundException('Caja no encontrada');
    }

    if (dto.status === CashRegisterStatus.INACTIVE) {
      const openSession = await this.prisma.cashSession.findFirst({
        where: { cashRegisterId: id, status: CashSessionStatus.OPEN },
      });
      if (openSession) {
        throw new BadRequestException(
          'No puedes desactivar esta caja porque tiene un turno abierto.',
        );
      }
    }

    if (dto.code) {
      const newCode = dto.code.trim().toUpperCase();
      if (newCode !== register.code) {
        const existingCode = await this.prisma.cashRegister.findUnique({
          where: {
            storeId_code: {
              storeId: register.storeId,
              code: newCode,
            },
          },
        });
        if (existingCode && existingCode.id !== id) {
          throw new ConflictException(
            `Ya existe una caja con el código "${dto.code}" en esta tienda`,
          );
        }
      }
    }

    const updated = await this.prisma.cashRegister.update({
      where: { id },
      data: {
        ...(dto.code ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
      include: {
        store: { select: { id: true, name: true, code: true } },
      },
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Usuario',
      user.role || 'Administrador',
      'CAJA_ACTUALIZADA',
      `Caja ${updated.name} (${updated.code}) actualizada. Estado: ${updated.status}`,
      updated.id,
    );

    return updated;
  }

  // =========================================================================
  // TURNOS / SESIONES (CASH SESSIONS)
  // =========================================================================

  async getCurrentSession(user: any, storeId?: string, businessId = 'default') {
    const where: Prisma.CashSessionWhereInput = {
      businessId,
      status: CashSessionStatus.OPEN,
    };

    if (storeId) {
      where.storeId = storeId;
    }

    const includeObj: any = {
      cashRegister: true,
      store: { select: { id: true, name: true, code: true } },
      openedByUser: { select: { id: true, name: true, email: true } },
      currentResponsibleUser: { select: { id: true, name: true, email: true } },
    };

    let session: any = null;

    if (this.prisma.cashSession?.findMany) {
      const allOpen = await this.prisma.cashSession.findMany({
        where,
        include: includeObj,
        orderBy: { openedAt: 'desc' },
      });

      const filtered = (allOpen || []).filter(
        (s: any) =>
          s.status === CashSessionStatus.OPEN &&
          (!storeId || s.storeId === storeId) &&
          (!businessId || !s.businessId || s.businessId === businessId),
      );

      // Prefer the session assigned to the current user; otherwise return the open session in the store
      // so the cashier can see that the register is occupied by another user and request/confirm a transfer.
      session =
        filtered.find(
          (s: any) =>
            user?.id &&
            (s.currentResponsibleUserId || s.openedByUserId) === user.id,
        ) ||
        filtered[0] ||
        null;
    }

    if (!session) {
      session = await this.prisma.cashSession.findFirst({
        where,
        include: includeObj,
        orderBy: { openedAt: 'desc' },
      });
    }

    if (!session) {
      return null;
    }

    const summary = await this.calculateSessionSummary(session.id);

    let activeTransfer: any = null;
    if ((this.prisma as any).cashTransfer) {
      activeTransfer = await (this.prisma as any).cashTransfer.findFirst({
        where: {
          cashSessionId: session.id,
          status: { in: [CashTransferStatus.PENDING, CashTransferStatus.APPROVED] },
        },
        include: {
          fromUser: { select: { id: true, name: true, email: true } },
          toUser: { select: { id: true, name: true, email: true } },
          requestedByUser: { select: { id: true, name: true, email: true } },
          authorizedByUser: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    const effectiveResponsibleId =
      session.currentResponsibleUserId || session.openedByUserId || null;
    const effectiveResponsibleUser =
      session.currentResponsibleUser || session.openedByUser || null;
    const isAssignedToCurrentUser = Boolean(
      !effectiveResponsibleId ||
      (user?.id && effectiveResponsibleId === user.id),
    );

    return {
      ...this.sanitizeSession(session),
      currentResponsibleUserId: effectiveResponsibleId,
      currentResponsibleUser: effectiveResponsibleUser,
      isAssignedToCurrentUser,
      activeTransfer: activeTransfer ? this.sanitizeTransfer(activeTransfer) : null,
      summary,
    };
  }

  private sanitizeTransfer(transfer: any) {
    if (!transfer) return transfer;
    const reqNum = transfer.transferNumber || transfer.requestNumber || '';
    const isWithoutArqueo =
      Boolean(transfer.noArqueoJustification) ||
      Boolean(transfer.noArqueoReason) ||
      transfer.withoutArqueo === true ||
      transfer.arqueoPerformed === false;
    return {
      ...transfer,
      requestNumber: reqNum,
      transferNumber: reqNum,
      deliveryConfirmedBy:
        transfer.deliveryConfirmedByUser || transfer.deliveryConfirmedBy || null,
      withoutArqueo: isWithoutArqueo,
      noArqueoReason:
        transfer.noArqueoJustification || transfer.noArqueoReason || null,
      cancellationReason:
        transfer.rejectionReason || transfer.cancellationReason || null,
      arqueoObservations:
        transfer.differenceNotes || transfer.arqueoObservations || null,
      expectedCashAmount:
        transfer.expectedCashAmount !== null && transfer.expectedCashAmount !== undefined
          ? Number(transfer.expectedCashAmount)
          : null,
      countedCashAmount:
        transfer.countedCashAmount !== null && transfer.countedCashAmount !== undefined
          ? Number(transfer.countedCashAmount)
          : null,
      differenceAmount:
        transfer.differenceAmount !== null && transfer.differenceAmount !== undefined
          ? Number(transfer.differenceAmount)
          : null,
      approvedBy:
        transfer.status === 'APPROVED' || transfer.status === 'COMPLETED'
          ? transfer.authorizedByUser || transfer.approvedBy || null
          : null,
      approvedAt:
        transfer.status === 'APPROVED' || transfer.status === 'COMPLETED'
          ? transfer.authorizedAt || transfer.approvedAt || null
          : null,
      rejectedBy:
        transfer.status === 'REJECTED'
          ? transfer.authorizedByUser || transfer.rejectedBy || null
          : null,
      rejectedAt:
        transfer.status === 'REJECTED'
          ? transfer.authorizedAt || transfer.rejectedAt || null
          : null,
    };
  }

  private sanitizeShift(shift: any) {
    if (!shift) return shift;
    const initialExpected = Number(shift.receivedBalance ?? shift.initialExpectedCash ?? 0);
    const finalExpected =
      shift.expectedBalance !== null && shift.expectedBalance !== undefined
        ? Number(shift.expectedBalance)
        : shift.finalExpectedCash !== null && shift.finalExpectedCash !== undefined
          ? Number(shift.finalExpectedCash)
          : null;
    const counted =
      shift.countedBalance !== null && shift.countedBalance !== undefined
        ? Number(shift.countedBalance)
        : shift.countedCash !== null && shift.countedCash !== undefined
          ? Number(shift.countedCash)
          : null;

    return {
      ...shift,
      receivedBalance: initialExpected,
      initialExpectedCash: initialExpected,
      expectedBalance: finalExpected,
      finalExpectedCash: finalExpected,
      countedBalance: counted,
      countedCash: counted,
      deliveredBalance:
        shift.deliveredBalance !== null && shift.deliveredBalance !== undefined
          ? Number(shift.deliveredBalance)
          : null,
      differenceAmount:
        shift.differenceAmount !== null && shift.differenceAmount !== undefined
          ? Number(shift.differenceAmount)
          : null,
    };
  }

  private sanitizeSession(session: any) {
    if (!session) return session;
    const effectiveResponsibleId =
      session.currentResponsibleUserId || session.openedByUserId || null;
    const effectiveResponsibleUser =
      session.currentResponsibleUser || session.openedByUser || null;
    return {
      ...session,
      currentResponsibleUserId: effectiveResponsibleId,
      ...(effectiveResponsibleUser ? { currentResponsibleUser: effectiveResponsibleUser } : {}),
      openingCashAmount: Number(session.openingCashAmount || 0),
      expectedCashAmount:
        session.expectedCashAmount !== null && session.expectedCashAmount !== undefined
          ? Number(session.expectedCashAmount)
          : null,
      countedCashAmount:
        session.countedCashAmount !== null && session.countedCashAmount !== undefined
          ? Number(session.countedCashAmount)
          : null,
      differenceAmount:
        session.differenceAmount !== null && session.differenceAmount !== undefined
          ? Number(session.differenceAmount)
          : null,
      ...(Array.isArray(session.shifts)
        ? { shifts: session.shifts.map((sh: any) => this.sanitizeShift(sh)) }
        : {}),
      ...(Array.isArray(session.transfers)
        ? { transfers: session.transfers.map((tr: any) => this.sanitizeTransfer(tr)) }
        : {}),
    };
  }

  async openSession(dto: OpenCashSessionDto, user: any, businessId = 'default') {
    // 1. Validate Store
    const store = await this.prisma.location.findFirst({
      where: { id: dto.storeId, businessId, active: true },
    });
    if (!store) {
      throw new NotFoundException('Tienda no encontrada o inactiva');
    }

    // 2. Validate Register
    const register = await this.prisma.cashRegister.findFirst({
      where: { id: dto.cashRegisterId, storeId: dto.storeId, businessId },
    });
    if (!register) {
      throw new NotFoundException('Caja no encontrada en la tienda especificada');
    }
    if (register.status !== CashRegisterStatus.ACTIVE) {
      throw new BadRequestException('La caja está inactiva y no puede ser abierta');
    }

    // 3. Validate no other open session for this register (RN01)
    const existingRegisterSession = await this.prisma.cashSession.findFirst({
      where: {
        cashRegisterId: dto.cashRegisterId,
        status: CashSessionStatus.OPEN,
      },
    });
    if (existingRegisterSession) {
      throw new ConflictException(
        'Esta caja ya cuenta con un turno abierto. Debe cerrarse antes de abrir uno nuevo.',
      );
    }

    // 4. Validate user does not already have an open session as responsible cashier in this store
    const existingUserSession = await this.prisma.cashSession.findFirst({
      where: {
        storeId: dto.storeId,
        openedByUserId: user.id,
        status: CashSessionStatus.OPEN,
      },
    });
    if (
      existingUserSession &&
      ((existingUserSession as any).currentResponsibleUserId ||
        existingUserSession.openedByUserId) === user.id
    ) {
      throw new ConflictException(
        'Ya tienes un turno abierto en esta tienda. Debes cerrarlo antes de abrir otra caja.',
      );
    }

    const openingAmount = Math.round(Number(dto.openingCashAmount) * 100) / 100;

    // 5. ATOMIC TRANSACTION: Create Session + Initial CashShift + Initial CashMovement OPENING
    const newSession = await this.prisma.$transaction(async (tx) => {
      const session = await tx.cashSession.create({
        data: {
          businessId,
          cashRegisterId: dto.cashRegisterId,
          storeId: dto.storeId,
          openedByUserId: user.id,
          currentResponsibleUserId: user.id,
          openingCashAmount: new Prisma.Decimal(openingAmount),
          status: CashSessionStatus.OPEN,
          notes: dto.notes?.trim() || null,
        } as any,
      });

      let initialShiftId: string | undefined;
      if (tx.cashShift) {
        const shiftData: Prisma.CashShiftUncheckedCreateInput = {
          businessId,
          cashSessionId: session.id,
          cashRegisterId: dto.cashRegisterId,
          storeId: dto.storeId,
          userId: user.id,
          shiftNumber: 1,
          startedAt: new Date(),
          receivedBalance: new Prisma.Decimal(openingAmount),
          status: CashShiftStatus.ACTIVE,
          notes: dto.notes?.trim() || 'Turno inicial de apertura',
        };
        const shift = await tx.cashShift.create({
          data: shiftData,
        });
        initialShiftId = shift.id;
        await tx.cashSession.update({
          where: { id: session.id },
          data: {
            activeShiftId: shift.id,
            currentResponsibleUserId: user.id,
          } as any,
        });
      }

      // Initial CashMovement for Opening Cash
      await tx.cashMovement.create({
        data: {
          businessId,
          cashSessionId: session.id,
          storeId: dto.storeId,
          cashRegisterId: dto.cashRegisterId,
          type: CashMovementType.OPENING,
          paymentMethod: SalePaymentMethod.CASH,
          amount: new Prisma.Decimal(openingAmount),
          description: 'Apertura de turno (Fondo inicial)',
          notes: dto.notes?.trim() || null,
          createdByUserId: user.id,
          ...(initialShiftId ? { cashShiftId: initialShiftId } : {}),
        } as any,
      });

      return session;
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Usuario',
      user.role || 'Cajero',
      'CASH_SESSION_OPENED',
      `Turno abierto en caja ${register.name} (${store.name}) con fondo inicial de S/ ${openingAmount.toFixed(2)}`,
      newSession.id,
    );

    return this.getSessionById(newSession.id, businessId);
  }

  // =========================================================================
  // ARQUEO Y CÁLCULO DE RESUMEN
  // =========================================================================

  async calculateSessionSummary(sessionId: string, txClient?: Prisma.TransactionClient) {
    const client = txClient || this.prisma;

    const session = await client.cashSession.findUnique({
      where: { id: sessionId },
      include: {
        movements: true,
      },
    });

    if (!session) {
      throw new NotFoundException('Sesión de caja no encontrada');
    }

    const openingDec = new Prisma.Decimal(session.openingCashAmount || 0);

    let cashSalesDec = new Prisma.Decimal(0);
    let yapeSalesDec = new Prisma.Decimal(0);
    let plinSalesDec = new Prisma.Decimal(0);
    let cardSalesDec = new Prisma.Decimal(0);
    let transferSalesDec = new Prisma.Decimal(0);

    let cashInDec = new Prisma.Decimal(0);
    let cashOutDec = new Prisma.Decimal(0);
    let cashDebtPaymentsDec = new Prisma.Decimal(0);
    let nonCashDebtPaymentsDec = new Prisma.Decimal(0);
    let cashLoanPaymentsDec = new Prisma.Decimal(0);
    let nonCashLoanPaymentsDec = new Prisma.Decimal(0);
    let cashSaleReversalsDec = new Prisma.Decimal(0);
    let nonCashSaleReversalsDec = new Prisma.Decimal(0);
    let closingAdjustmentsDec = new Prisma.Decimal(0);

    for (const mov of session.movements) {
      const amtDec = new Prisma.Decimal(mov.amount || 0);

      switch (mov.type) {
        case CashMovementType.SALE:
          if (mov.paymentMethod === SalePaymentMethod.CASH) cashSalesDec = cashSalesDec.plus(amtDec);
          else if (mov.paymentMethod === SalePaymentMethod.YAPE) yapeSalesDec = yapeSalesDec.plus(amtDec);
          else if (mov.paymentMethod === SalePaymentMethod.PLIN) plinSalesDec = plinSalesDec.plus(amtDec);
          else if (mov.paymentMethod === SalePaymentMethod.CARD) cardSalesDec = cardSalesDec.plus(amtDec);
          else if (mov.paymentMethod === SalePaymentMethod.TRANSFER) transferSalesDec = transferSalesDec.plus(amtDec);
          break;

        case CashMovementType.SALE_REVERSAL:
          if (mov.paymentMethod === SalePaymentMethod.CASH) cashSaleReversalsDec = cashSaleReversalsDec.plus(amtDec.abs());
          else nonCashSaleReversalsDec = nonCashSaleReversalsDec.plus(amtDec.abs());
          break;

        case CashMovementType.CASH_IN:
          cashInDec = cashInDec.plus(amtDec.abs());
          break;

        case CashMovementType.CASH_OUT:
          cashOutDec = cashOutDec.plus(amtDec.abs());
          break;

        case CashMovementType.DEBT_PAYMENT:
          if (mov.paymentMethod === SalePaymentMethod.CASH) cashDebtPaymentsDec = cashDebtPaymentsDec.plus(amtDec);
          else nonCashDebtPaymentsDec = nonCashDebtPaymentsDec.plus(amtDec);
          break;

        case CashMovementType.LOAN_PAYMENT:
          if (mov.paymentMethod === SalePaymentMethod.CASH) cashLoanPaymentsDec = cashLoanPaymentsDec.plus(amtDec);
          else nonCashLoanPaymentsDec = nonCashLoanPaymentsDec.plus(amtDec);
          break;

        case CashMovementType.CLOSING_ADJUSTMENT:
          closingAdjustmentsDec = closingAdjustmentsDec.plus(amtDec);
          break;

        default:
          break;
      }
    }

    // Find credit sales for this session
    const creditSalesPayments = await client.salePayment.findMany({
      where: {
        sale: {
          cashSessionId: sessionId,
          status: { not: 'ANULLED' },
        },
        method: SalePaymentMethod.CREDIT,
      },
    });

    const creditSalesDec = creditSalesPayments.reduce(
      (sum, p) => sum.plus(new Prisma.Decimal(p.amount || 0)),
      new Prisma.Decimal(0),
    );

    // Number of completed non-annulled sales in this session
    const salesCount = await client.sale.count({
      where: {
        cashSessionId: sessionId,
        status: { not: 'ANULLED' },
      },
    });

    // Net expected cash in physical drawer:
    // Opening + CASH sales + CASH IN + CASH debt + CASH loan + adjustments - CASH OUT - CASH reversals
    const expectedCashDec = openingDec
      .plus(cashSalesDec)
      .plus(cashInDec)
      .plus(cashDebtPaymentsDec)
      .plus(cashLoanPaymentsDec)
      .plus(closingAdjustmentsDec)
      .minus(cashOutDec)
      .minus(cashSaleReversalsDec);

    const totalSalesDec = cashSalesDec
      .plus(yapeSalesDec)
      .plus(plinSalesDec)
      .plus(cardSalesDec)
      .plus(transferSalesDec)
      .plus(creditSalesDec);

    return {
      openingCash: openingDec.toDecimalPlaces(2).toNumber(),
      cashSales: cashSalesDec.toDecimalPlaces(2).toNumber(),
      yapeSales: yapeSalesDec.toDecimalPlaces(2).toNumber(),
      plinSales: plinSalesDec.toDecimalPlaces(2).toNumber(),
      cardSales: cardSalesDec.toDecimalPlaces(2).toNumber(),
      transferSales: transferSalesDec.toDecimalPlaces(2).toNumber(),
      creditSales: creditSalesDec.toDecimalPlaces(2).toNumber(),
      cashIn: cashInDec.toDecimalPlaces(2).toNumber(),
      cashOut: cashOutDec.toDecimalPlaces(2).toNumber(),
      cashDebtPayments: cashDebtPaymentsDec.toDecimalPlaces(2).toNumber(),
      cashLoanPayments: cashLoanPaymentsDec.toDecimalPlaces(2).toNumber(),
      cashSaleReversals: cashSaleReversalsDec.toDecimalPlaces(2).toNumber(),
      closingAdjustments: closingAdjustmentsDec.toDecimalPlaces(2).toNumber(),
      expectedCashAmount: expectedCashDec.toDecimalPlaces(2).toNumber(),
      totalSalesAmount: totalSalesDec.toDecimalPlaces(2).toNumber(),
      salesCount,
      // Methods total summary
      methodsSummary: {
        CASH: expectedCashDec.minus(openingDec).toDecimalPlaces(2).toNumber(),
        YAPE: yapeSalesDec.plus(nonCashDebtPaymentsDec).toDecimalPlaces(2).toNumber(),
        PLIN: plinSalesDec.toDecimalPlaces(2).toNumber(),
        CARD: cardSalesDec.toDecimalPlaces(2).toNumber(),
        TRANSFER: transferSalesDec.toDecimalPlaces(2).toNumber(),
        CREDIT: creditSalesDec.toDecimalPlaces(2).toNumber(),
      },
    };
  }

  // =========================================================================
  // MOVIMIENTOS MANUALES (INGRESO / RETIRO)
  // =========================================================================

  async checkMovementPermission(user: any, type: 'CASH_IN' | 'CASH_OUT'): Promise<void> {
    if (!user || !user.id) {
      throw new UnauthorizedException('No autenticado. Inicie sesión para continuar.');
    }

    if (user.role === 'Administrador') {
      return;
    }

    let permissions: string[] = user.permissions || [];
    if ((!user.permissions || user.permissions.length === 0) && user.id && this.prisma?.user) {
      const dbUser = await this.prisma.user.findUnique({
        where: { id: user.id },
        include: {
          roleEntity: {
            include: {
              permissions: { include: { permission: true } },
            },
          },
        },
      });
      if (dbUser?.roleEntity?.permissions) {
        permissions = dbUser.roleEntity.permissions.map((rp: any) => rp.permission.code);
      } else if (dbUser?.role && this.prisma?.role) {
        const role = await this.prisma.role.findUnique({
          where: { name: dbUser.role },
          include: { permissions: { include: { permission: true } } },
        });
        if (role?.permissions) {
          permissions = role.permissions.map((rp: any) => rp.permission.code);
        }
      }
    }

    if (type === 'CASH_IN') {
      const canIn =
        permissions.includes('cash.cash_in') ||
        permissions.includes('CAJA_INGRESAR_EFECTIVO');
      if (!canIn) {
        throw new ForbiddenException(
          'No tienes permiso para registrar ingresos manuales de caja.',
        );
      }
    } else if (type === 'CASH_OUT') {
      const canOut =
        permissions.includes('cash.cash_out') ||
        permissions.includes('CAJA_RETIRAR_EFECTIVO');
      if (!canOut) {
        throw new ForbiddenException(
          'No tienes permiso para registrar retiros de caja.',
        );
      }
    }
  }

  async addManualMovement(
    sessionId: string,
    dto: CreateCashMovementDto,
    user: any,
    businessId = 'default',
  ) {
    // 1. Validar permisos explícitos de caja
    await this.checkMovementPermission(user, dto.type);

    const session = await this.prisma.cashSession.findUnique({
      where: { id: sessionId },
      include: {
        cashRegister: true,
        store: true,
      },
    });

    if (!session || session.businessId !== businessId) {
      throw new NotFoundException('Sesión de caja no encontrada');
    }
    if (session.status !== CashSessionStatus.OPEN) {
      throw new BadRequestException(
        'El turno está cerrado. No se pueden registrar movimientos en una sesión cerrada.',
      );
    }

    // RN04 & RN12: Solo el cajero responsable activo (o un Administrador) puede realizar operaciones monetarias en la caja
    const activeResponsibleId =
      (session as any).currentResponsibleUserId || session.openedByUserId;
    if (
      activeResponsibleId &&
      user?.id &&
      activeResponsibleId !== user.id &&
      user.role !== 'Administrador'
    ) {
      throw new ForbiddenException(
        'La caja seleccionada se encuentra abierta y asignada a otro usuario. Para continuar operando, debes solicitar una transferencia de caja.',
      );
    }

    const currentSummary = await this.calculateSessionSummary(sessionId);
    const amountVal = Math.round(Math.abs(dto.amount) * 100) / 100;
    const signedAmount = dto.type === 'CASH_OUT' ? -amountVal : amountVal;

    const projectedCash =
      dto.type === 'CASH_OUT'
        ? Math.round((currentSummary.expectedCashAmount - amountVal) * 100) / 100
        : Math.round((currentSummary.expectedCashAmount + amountVal) * 100) / 100;

    let warning: string | null = null;
    if (projectedCash < 0) {
      warning = `Este movimiento dejará la caja con un efectivo esperado negativo de S/ ${projectedCash.toFixed(2)}.`;
    }

    const movement = await this.prisma.cashMovement.create({
      data: {
        businessId,
        cashSessionId: sessionId,
        storeId: session.storeId,
        cashRegisterId: session.cashRegisterId,
        type:
          dto.type === 'CASH_IN'
            ? CashMovementType.CASH_IN
            : CashMovementType.CASH_OUT,
        paymentMethod: SalePaymentMethod.CASH,
        amount: new Prisma.Decimal(signedAmount),
        description: dto.reason.trim(),
        notes: dto.notes?.trim() || null,
        createdByUserId: user.id,
        ...((session as any).activeShiftId
          ? { cashShiftId: (session as any).activeShiftId }
          : {}),
      } as any,
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Usuario',
      user.role || 'Cajero',
      dto.type === 'CASH_IN' ? 'CASH_IN' : 'CASH_OUT',
      `${dto.type === 'CASH_IN' ? 'Ingreso' : 'Retiro'} manual de S/ ${amountVal.toFixed(2)} en caja ${session.cashRegister.name}. Motivo: ${dto.reason.trim()}`,
      movement.id,
    );

    const updatedSummary = await this.calculateSessionSummary(sessionId);

    return {
      movement,
      summary: updatedSummary,
      warning,
    };
  }

  // =========================================================================
  // CIERRE DE TURNO
  // =========================================================================

  async closeSession(
    sessionId: string,
    dto: CloseCashSessionDto,
    user: any,
    businessId = 'default',
  ) {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.cashSession.findUnique({
        where: { id: sessionId },
        include: { cashRegister: true, store: true },
      });

      if (!session || session.businessId !== businessId) {
        throw new NotFoundException('Sesión de caja no encontrada');
      }
      if (session.status === CashSessionStatus.CLOSED) {
        throw new ConflictException('Esta caja ya fue cerrada.');
      }

      // RN04: Validar que quien cierra sea el cajero con turno activo o un Administrador
      const activeResponsibleId =
        (session as any).currentResponsibleUserId || session.openedByUserId;
      if (
        activeResponsibleId &&
        user?.id &&
        activeResponsibleId !== user.id &&
        user.role !== 'Administrador'
      ) {
        throw new ForbiddenException(
          'No puedes cerrar esta sesión de caja porque el turno activo pertenece a otro cajero.',
        );
      }

      // Re-calculate expected cash within transaction (RN14: consolida todos los turnos)
      const summary = await this.calculateSessionSummary(sessionId, tx);
      const expectedCashDec = new Prisma.Decimal(summary.expectedCashAmount);
      const countedCashDec = new Prisma.Decimal(dto.countedCashAmount);
      const differenceDec = countedCashDec.minus(expectedCashDec);
      const now = new Date();

      // Close active CashShift if present
      if (tx.cashShift) {
        const activeShift = await tx.cashShift.findFirst({
          where: {
            cashSessionId: sessionId,
            status: CashShiftStatus.ACTIVE,
          },
        });
        if (activeShift) {
          const shiftCloseData: Prisma.CashShiftUpdateInput = {
            status: CashShiftStatus.CLOSED,
            endedAt: now,
            expectedBalance: expectedCashDec.toDecimalPlaces(2),
            countedBalance: countedCashDec.toDecimalPlaces(2),
            deliveredBalance: countedCashDec.toDecimalPlaces(2),
            differenceAmount: differenceDec.toDecimalPlaces(2),
            notes: dto.notes?.trim() || activeShift.notes,
          };
          await tx.cashShift.update({
            where: { id: activeShift.id },
            data: shiftCloseData,
          });
        }
      }

      // Cancel any remaining PENDING/APPROVED transfers on this session upon final close
      if ((tx as any).cashTransfer) {
        await (tx as any).cashTransfer.updateMany({
          where: {
            cashSessionId: sessionId,
            status: { in: [CashTransferStatus.PENDING, CashTransferStatus.APPROVED] },
          },
          data: {
            status: CashTransferStatus.CANCELLED,
            cancelledAt: now,
            rejectionReason: 'Cancelada automáticamente por cierre definitivo de sesión de caja',
          },
        });
      }

      const closedSession = await tx.cashSession.update({
        where: { id: sessionId },
        data: {
          status: CashSessionStatus.CLOSED,
          closedAt: now,
          closedByUserId: user.id,
          expectedCashAmount: expectedCashDec.toDecimalPlaces(2),
          countedCashAmount: countedCashDec.toDecimalPlaces(2),
          differenceAmount: differenceDec.toDecimalPlaces(2),
          notes: dto.notes?.trim() || session.notes,
        },
      });

      const diffNum = differenceDec.toDecimalPlaces(2).toNumber();
      let diffType = 'Cuadra';
      if (diffNum > 0) diffType = `Sobrante (+S/ ${diffNum.toFixed(2)})`;
      else if (diffNum < 0) diffType = `Faltante (-S/ ${Math.abs(diffNum).toFixed(2)})`;

      const mappedRole: any =
        user?.role === 'Administrador' || user?.role === 'ADMIN'
          ? 'Administrador'
          : user?.role === 'Cajero'
            ? 'Cajero'
            : 'Generico';

      if (tx.auditLog) {
        await tx.auditLog.create({
          data: {
            userId: user.id || 'system',
            userName: user.name || 'Usuario',
            userRole: mappedRole,
            action: 'CASH_SESSION_CLOSED',
            details: `Turno cerrado en ${session.cashRegister.name}. Esperado: S/ ${summary.expectedCashAmount.toFixed(2)}, Contado: S/ ${dto.countedCashAmount.toFixed(2)}, Diferencia: ${diffType}`,
            targetId: closedSession.id,
          },
        });
      } else {
        await this.auditService.logAudit(
          user.id,
          user.name || 'Usuario',
          mappedRole,
          'CASH_SESSION_CLOSED',
          `Turno cerrado en ${session.cashRegister.name}. Esperado: S/ ${summary.expectedCashAmount.toFixed(2)}, Contado: S/ ${dto.countedCashAmount.toFixed(2)}, Diferencia: ${diffType}`,
          closedSession.id,
        );
      }

      return {
        ...this.sanitizeSession(closedSession),
        summary,
        differenceType: differenceDec.isZero()
          ? 'CUADRA'
          : differenceDec.isPositive()
            ? 'SOBRANTE'
            : 'FALTANTE',
      };
    });
  }

  // =========================================================================
  // CONSULTAS HISTÓRICAS
  // =========================================================================

  async getSessionById(sessionId: string, businessId = 'default') {
    const session: any = await this.prisma.cashSession.findUnique({
      where: { id: sessionId },
      include: {
        cashRegister: true,
        store: { select: { id: true, name: true, code: true } },
        openedByUser: { select: { id: true, name: true, email: true } },
        currentResponsibleUser: { select: { id: true, name: true, email: true } },
        closedByUser: { select: { id: true, name: true, email: true } },
        shifts: {
          orderBy: { shiftNumber: 'asc' },
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
        },
        transfers: {
          orderBy: { createdAt: 'asc' },
          include: {
            fromUser: { select: { id: true, name: true, email: true } },
            toUser: { select: { id: true, name: true, email: true } },
            requestedByUser: { select: { id: true, name: true, email: true } },
            authorizedByUser: { select: { id: true, name: true, email: true } },
            incidentResolvedBy: { select: { id: true, name: true, email: true } },
          },
        },
        movements: {
          orderBy: { createdAt: 'desc' },
          include: {
            createdByUser: { select: { id: true, name: true } },
          },
        },
        sales: {
          orderBy: { createdAt: 'desc' },
          include: {
            client: { select: { id: true, name: true, clientNumber: true } },
            payments: true,
            receipt: true,
          },
        },
      } as any,
    });

    if (!session || session.businessId !== businessId) {
      throw new NotFoundException('Sesión de caja no encontrada');
    }

    const summary = await this.calculateSessionSummary(session.id);

    // Consolidate shifts & transfers for Section 15 (Cierre definitivo de caja)
    const rawShifts: any[] = Array.isArray(session.shifts) ? session.shifts : [];
    const rawTransfers: any[] = Array.isArray(session.transfers) ? session.transfers : [];
    const rawSales: any[] = Array.isArray(session.sales) ? session.sales : [];
    const rawMovements: any[] = Array.isArray(session.movements) ? session.movements : [];

    const consolidatedShifts = rawShifts.map((sh) => {
      const sanitizedSh = this.sanitizeShift(sh);
      const shiftSales = rawSales.filter(
        (sale) =>
          sale.status !== 'ANULLED' &&
          (sale.cashShiftId === sh.id ||
            (!sale.cashShiftId &&
              (sale.responsibleUserId || sale.userId) === sh.userId &&
              new Date(sale.createdAt) >= new Date(sh.startedAt) &&
              (!sh.endedAt || new Date(sale.createdAt) <= new Date(sh.endedAt)))),
      );
      const shiftMovements = rawMovements.filter(
        (mov) =>
          mov.cashShiftId === sh.id ||
          (!mov.cashShiftId &&
            mov.createdByUserId === sh.userId &&
            new Date(mov.createdAt) >= new Date(sh.startedAt) &&
            (!sh.endedAt || new Date(mov.createdAt) <= new Date(sh.endedAt))),
      );

      const salesTotal =
        Math.round(
          shiftSales.reduce((acc, s) => acc + Number(s.total || 0), 0) * 100,
        ) / 100;
      const cashInTotal =
        Math.round(
          shiftMovements
            .filter((m) => m.type === CashMovementType.CASH_IN)
            .reduce((acc, m) => acc + Math.abs(Number(m.amount || 0)), 0) * 100,
        ) / 100;
      const cashOutTotal =
        Math.round(
          shiftMovements
            .filter((m) => m.type === CashMovementType.CASH_OUT)
            .reduce((acc, m) => acc + Math.abs(Number(m.amount || 0)), 0) * 100,
        ) / 100;

      return {
        ...sanitizedSh,
        salesCount: shiftSales.length,
        salesTotal,
        cashInTotal,
        cashOutTotal,
      };
    });

    const completedTransfers = rawTransfers
      .filter((t) => t.status === CashTransferStatus.COMPLETED)
      .map((t) => this.sanitizeTransfer(t));

    const intermediateDifferencesTotal =
      Math.round(
        completedTransfers.reduce(
          (acc, t) => acc + Number(t.differenceAmount || 0),
          0,
        ) * 100,
      ) / 100;

    const pendingIncidents = rawTransfers
      .filter((t) => t.pendingIncident)
      .map((t) => this.sanitizeTransfer(t));

    return {
      ...this.sanitizeSession(session),
      shifts: consolidatedShifts,
      consolidation: {
        shiftsCount: consolidatedShifts.length || 1,
        completedTransfersCount: completedTransfers.length,
        intermediateDifferencesTotal,
        pendingIncidentsCount: pendingIncidents.length,
        pendingIncidents,
      },
      summary,
    };
  }

  async getSessionsHistory(query: GetCashSessionsQueryDto, businessId = 'default') {
    const where: Prisma.CashSessionWhereInput = { businessId };

    if (query.storeId) where.storeId = query.storeId;
    if (query.cashRegisterId) where.cashRegisterId = query.cashRegisterId;
    if (query.userId) where.openedByUserId = query.userId;
    if (query.status) where.status = query.status;

    if (query.startDate || query.endDate) {
      where.openedAt = {};
      if (query.startDate) where.openedAt.gte = new Date(query.startDate);
      if (query.endDate) {
        const end = new Date(query.endDate);
        end.setHours(23, 59, 59, 999);
        where.openedAt.lte = end;
      }
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const [total, sessions] = await Promise.all([
      this.prisma.cashSession.count({ where }),
      this.prisma.cashSession.findMany({
        where,
        include: {
          cashRegister: true,
          store: { select: { id: true, name: true, code: true } },
          openedByUser: { select: { id: true, name: true, email: true } },
          currentResponsibleUser: { select: { id: true, name: true, email: true } },
          closedByUser: { select: { id: true, name: true, email: true } },
        } as any,
        orderBy: { openedAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      items: sessions.map((s) => this.sanitizeSession(s)),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getMovements(query: GetCashMovementsQueryDto, businessId = 'default') {
    const where: Prisma.CashMovementWhereInput = { businessId };

    if (query.cashSessionId) where.cashSessionId = query.cashSessionId;
    if (query.storeId) where.storeId = query.storeId;
    if (query.type) where.type = query.type;
    if (query.paymentMethod) where.paymentMethod = query.paymentMethod;

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) where.createdAt.gte = new Date(query.startDate);
      if (query.endDate) {
        const end = new Date(query.endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 30));
    const skip = (page - 1) * limit;

    const [total, movements] = await Promise.all([
      this.prisma.cashMovement.count({ where }),
      this.prisma.cashMovement.findMany({
        where,
        include: {
          store: { select: { id: true, name: true } },
          cashRegister: { select: { id: true, name: true, code: true } },
          createdByUser: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      items: movements,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // =========================================================================
  // CONFIGURACIÓN DE COMPROBANTE / BOLETA
  // =========================================================================

  async getReceiptConfig(storeId?: string, businessId = 'default') {
    const settingKey = storeId ? `receipt_config_${storeId}` : 'receipt_config';
    let val = await this.settingsService.getSetting(settingKey);

    if (!val && storeId) {
      // Fallback to global config
      val = await this.settingsService.getSetting('receipt_config');
    }

    if (!val) {
      return DEFAULT_RECEIPT_CONFIG;
    }

    try {
      return { ...DEFAULT_RECEIPT_CONFIG, ...JSON.parse(val) };
    } catch {
      return DEFAULT_RECEIPT_CONFIG;
    }
  }

  async updateReceiptConfig(
    dto: ReceiptConfigDto,
    user: any,
    storeId?: string,
    businessId = 'default',
  ) {
    const settingKey = storeId ? `receipt_config_${storeId}` : 'receipt_config';
    const current = await this.getReceiptConfig(storeId, businessId);
    const merged = { ...current, ...dto };

    await this.settingsService.setSetting(
      settingKey,
      JSON.stringify(merged),
      user,
      'Configuración de Boleta de Venta Simple',
    );

    await this.auditService.logAudit(
      user.id,
      user.name || 'Usuario',
      user.role || 'Administrador',
      'RECEIPT_CONFIG_UPDATED',
      `Configuración de boleta actualizada${storeId ? ` para tienda ${storeId}` : ' globalmente'}`,
      settingKey,
    );

    return merged;
  }

  // =========================================================================
  // BOLETAS / RECEIPTS
  // =========================================================================

  /**
   * Generates next receipt number atomically using ReceiptSequence counter table
   */
  async generateNextReceiptNumber(
    tx: Prisma.TransactionClient,
    series = 'B001',
    businessId = 'default',
  ): Promise<{ number: string; sequence: number; series: string }> {
    // Atomic upsert with Postgres increment returning sequence
    const result: Array<{ currentSequence: number }> = await tx.$queryRaw`
      INSERT INTO "ReceiptSequence" ("id", "businessId", "series", "currentSequence", "updatedAt")
      VALUES (gen_random_uuid(), ${businessId}, ${series}, 1, NOW())
      ON CONFLICT ("businessId", "series")
      DO UPDATE SET "currentSequence" = "ReceiptSequence"."currentSequence" + 1, "updatedAt" = NOW()
      RETURNING "currentSequence";
    `;

    const seq = result[0]?.currentSequence || 1;
    const number = `${series}-${String(seq).padStart(6, '0')}`;
    return { number, sequence: seq, series };
  }

  async getReceiptBySaleId(saleId: string) {
    const receipt = await this.prisma.receipt.findUnique({
      where: { saleId },
      include: {
        sale: {
          include: {
            items: true,
            payments: true,
            store: true,
            client: true,
          },
        },
      },
    });

    if (!receipt) {
      throw new NotFoundException('Comprobante no encontrado para esta venta');
    }

    return receipt;
  }

  async reprintReceipt(saleId: string, user: any) {
    const receipt = await this.prisma.receipt.findUnique({
      where: { saleId },
      include: {
        sale: {
          include: {
            items: true,
            payments: true,
            store: true,
            client: true,
          },
        },
      },
    });

    if (!receipt) {
      throw new NotFoundException('Comprobante no encontrado para esta venta');
    }

    const updated = await this.prisma.receipt.update({
      where: { id: receipt.id },
      data: {
        reprintedCount: { increment: 1 },
        lastReprintedAt: new Date(),
      },
      include: {
        sale: {
          include: {
            items: true,
            payments: true,
            store: true,
            client: true,
          },
        },
      },
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Usuario',
      user.role || 'Cajero',
      'RECEIPT_REPRINTED',
      `Boleta ${updated.number} reimpresa por ${user.name || 'Usuario'} (Copia #${updated.reprintedCount})`,
      updated.id,
    );

    return updated;
  }

  // =========================================================================
  // TRANSFERENCIA DE CAJA Y RELEVO DE CAJEROS (RN01–RN30)
  // =========================================================================

  private getTransferIncludes() {
    return {
      cashRegister: { select: { id: true, name: true, code: true, status: true } },
      store: { select: { id: true, name: true, code: true } },
      cashSession: {
        select: {
          id: true,
          status: true,
          openedAt: true,
          openingCashAmount: true,
          openedByUserId: true,
          currentResponsibleUserId: true,
          activeShiftId: true,
        },
      },
      fromUser: { select: { id: true, name: true, email: true, role: true } },
      toUser: { select: { id: true, name: true, email: true, role: true } },
      requestedByUser: { select: { id: true, name: true, email: true, role: true } },
      authorizedByUser: { select: { id: true, name: true, email: true, role: true } },
      deliveryConfirmedByUser: { select: { id: true, name: true, email: true, role: true } },
      fromShift: true,
      toShift: true,
    };
  }

  async getAvailableCashiers(storeId?: string, businessId = 'default') {
    if (!(this.prisma as any).user) return [];
    const users = await this.prisma.user.findMany({
      where: {
        active: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
      },
      orderBy: { name: 'asc' },
    });
    return users;
  }

  async createCashTransfer(
    dto: CreateCashTransferDto,
    user: any,
    businessId = 'default',
  ) {
    if (!user || !user.id) {
      throw new UnauthorizedException('Debe iniciar sesión para solicitar una transferencia de caja.');
    }

    // 1. Buscar la sesión de caja (por cashSessionId o por cashRegisterId)
    let session: any = null;
    if (dto.cashSessionId) {
      session = await this.prisma.cashSession.findUnique({
        where: { id: dto.cashSessionId },
        include: {
          cashRegister: true,
          store: true,
          openedByUser: { select: { id: true, name: true, email: true } },
          currentResponsibleUser: { select: { id: true, name: true, email: true } },
        } as any,
      });
    } else if (dto.cashRegisterId) {
      session = await this.prisma.cashSession.findFirst({
        where: {
          cashRegisterId: dto.cashRegisterId,
          status: CashSessionStatus.OPEN,
        },
        include: {
          cashRegister: true,
          store: true,
          openedByUser: { select: { id: true, name: true, email: true } },
          currentResponsibleUser: { select: { id: true, name: true, email: true } },
        } as any,
      });
    }

    if (!session || (session.businessId && session.businessId !== businessId)) {
      throw new NotFoundException('No se encontró una sesión de caja válida para transferir.');
    }

    // RN19 & CP14: No se permite transferir una caja cerrada
    if (session.status !== CashSessionStatus.OPEN) {
      throw new BadRequestException(
        'No se permite transferir una caja cerrada. La sesión de caja debe estar abierta (RN19).',
      );
    }

    // Identificar al cajero actual responsable (RN07)
    const fromUserId = session.currentResponsibleUserId || session.openedByUserId;
    if (!fromUserId) {
      throw new BadRequestException('La sesión de caja no tiene un cajero responsable asignado.');
    }

    // Identificar al cajero receptor (RN07)
    const toUserId = dto.toUserId?.trim() || user.id;

    // RN20 & CP15: No se permite transferir una caja al mismo usuario que ya tiene el turno activo
    if (fromUserId === toUserId) {
      throw new BadRequestException(
        'No se permite transferir la caja al mismo usuario que ya tiene el turno activo (RN20).',
      );
    }

    // Validar que el usuario receptor exista, esté activo y tenga permiso para operar caja
    if ((this.prisma as any).user) {
      const targetUser = await this.prisma.user.findUnique({
        where: { id: toUserId },
      });
      if (!targetUser) {
        throw new NotFoundException('El usuario receptor especificado no existe.');
      }
      if (
        targetUser.active === false ||
        ((targetUser as any).status && (targetUser as any).status !== 'Activo')
      ) {
        throw new BadRequestException(
          'El usuario receptor se encuentra inactivo y no puede recibir la caja.',
        );
      }
    }

    // Validar que el usuario receptor no tenga ya otra sesión abierta como responsable en la tienda
    if (this.prisma.cashSession?.findMany) {
      const openStoreSessions = await this.prisma.cashSession.findMany({
        where: {
          storeId: session.storeId,
          status: CashSessionStatus.OPEN,
        },
      });
      const otherOpenForReceiver = (openStoreSessions || []).find(
        (s: any) =>
          s.id !== session.id &&
          s.status === CashSessionStatus.OPEN &&
          (s.currentResponsibleUserId || s.openedByUserId) === toUserId,
      );
      if (otherOpenForReceiver) {
        throw new ConflictException(
          'El cajero receptor ya tiene otra caja abierta bajo su responsabilidad en esta tienda.',
        );
      }
    }

    // RN18 & CP08: No deben existir dos transferencias activas simultáneamente sobre una misma sesión de caja
    const existingActiveTransfer = await (this.prisma as any).cashTransfer.findFirst({
      where: {
        cashSessionId: session.id,
        status: { in: [CashTransferStatus.PENDING, CashTransferStatus.APPROVED] },
      },
      include: this.getTransferIncludes(),
    });
    if (existingActiveTransfer) {
      if (
        existingActiveTransfer.status === CashTransferStatus.PENDING &&
        (existingActiveTransfer.requestedByUserId === user.id ||
          existingActiveTransfer.toUserId === toUserId)
      ) {
        throw new ConflictException(
          'Ya existe una solicitud de transferencia pendiente.',
        );
      }
      throw new ConflictException(
        'Ya existe una solicitud de transferencia activa sobre esta sesión de caja. Debe completarse, rechazarse o cancelarse antes de crear otra (RN18).',
      );
    }

    // Validar motivo y observaciones (Sección 7)
    const reason = (dto.reason || '').trim();
    if (!reason) {
      throw new BadRequestException('Debe seleccionar o indicar el motivo de la transferencia.');
    }

    const observations = dto.observations?.trim() || null;
    const isOtherReason = reason.toLowerCase() === 'otro';
    const isExceptional = dto.modality === CashTransferModality.EXCEPTIONAL;

    if ((isExceptional || isOtherReason) && !observations) {
      throw new BadRequestException(
        'Las observaciones son obligatorias para transferencias excepcionales y para el motivo "Otro".',
      );
    }

    // Calcular saldo esperado al momento de la solicitud
    const summary = await this.calculateSessionSummary(session.id);
    const expectedCashAmount = summary.expectedCashAmount;

    // Si es transferencia NORMAL y quien solicita es el propio cajero saliente (o se autentica entrega inmediata),
    // registrar la confirmación de entrega de A (RN10)
    let deliveryConfirmedAt: Date | null = null;
    let deliveryConfirmedById: string | null = null;
    if (
      dto.modality === CashTransferModality.NORMAL &&
      user.id === fromUserId &&
      dto.confirmDeliveryNow !== false
    ) {
      deliveryConfirmedAt = new Date();
      deliveryConfirmedById = fromUserId;
    }

    // Buscar el turno activo actual si existe
    let activeShiftId: string | null = session.activeShiftId || null;
    if (!activeShiftId && (this.prisma as any).cashShift) {
      const currentShift = await (this.prisma as any).cashShift.findFirst({
        where: {
          cashSessionId: session.id,
          status: CashShiftStatus.ACTIVE,
        },
      });
      if (currentShift) {
        activeShiftId = currentShift.id;
      }
    }

    const totalCount = await (this.prisma as any).cashTransfer.count();
    const transferNumber = `TRF-${String(totalCount + 1).padStart(6, '0')}`;

    const created = await (this.prisma as any).cashTransfer.create({
      data: {
        businessId,
        transferNumber,
        cashSessionId: session.id,
        cashRegisterId: session.cashRegisterId,
        storeId: session.storeId,
        fromShiftId: activeShiftId,
        fromUserId,
        toUserId,
        requestedByUserId: user.id,
        modality: dto.modality,
        reason,
        observations,
        status: CashTransferStatus.PENDING,
        expectedCashAmount: new Prisma.Decimal(expectedCashAmount),
        deliveryConfirmedAt,
        deliveryConfirmedByUserId: deliveryConfirmedById,
      },
      include: this.getTransferIncludes(),
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Usuario',
      user.role || 'Cajero',
      'CASH_TRANSFER_REQUESTED',
      `Solicitud de transferencia ${transferNumber} (${dto.modality}) creada en caja ${session.cashRegister?.name || session.cashRegisterId}. De: ${created.fromUser?.name || fromUserId} -> Para: ${created.toUser?.name || toUserId}. Motivo: ${reason}`,
      created.id,
    );

    return {
      ...this.sanitizeTransfer(created),
      message: 'Tu solicitud de transferencia de caja ha sido registrada correctamente.',
    };
  }

  async getCashTransfers(
    query: GetCashTransfersQueryDto,
    user?: any,
    businessId = 'default',
  ) {
    const where: any = { businessId };

    if (query.storeId) where.storeId = query.storeId;
    if (query.cashRegisterId) where.cashRegisterId = query.cashRegisterId;
    if (query.cashSessionId) where.cashSessionId = query.cashSessionId;
    if (query.status) where.status = query.status;
    if (query.modality) where.modality = query.modality;
    if (query.pendingIncident !== undefined) {
      where.pendingIncident = String(query.pendingIncident) === 'true';
    }

    if (query.userId) {
      where.OR = [
        { fromUserId: query.userId },
        { toUserId: query.userId },
        { requestedByUserId: query.userId },
      ];
    }

    if (query.startDate || query.endDate) {
      where.requestedAt = {};
      if (query.startDate) where.requestedAt.gte = new Date(query.startDate);
      if (query.endDate) {
        const end = new Date(query.endDate);
        end.setHours(23, 59, 59, 999);
        where.requestedAt.lte = end;
      }
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      (this.prisma as any).cashTransfer.count({ where }),
      (this.prisma as any).cashTransfer.findMany({
        where,
        include: this.getTransferIncludes(),
        orderBy: { requestedAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      items: (items || []).map((t: any) => this.sanitizeTransfer(t)),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getCashTransfersHistory(
    query: GetCashTransfersQueryDto,
    user?: any,
    businessId = 'default',
  ) {
    return this.getCashTransfers(query, user, businessId);
  }

  async getCashTransferById(id: string, user?: any, businessId = 'default') {
    const transfer = await (this.prisma as any).cashTransfer.findUnique({
      where: { id },
      include: this.getTransferIncludes(),
    });

    if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
      throw new NotFoundException('Solicitud de transferencia de caja no encontrada.');
    }

    let liveExpectedCash =
      transfer.expectedCashAmount !== null && transfer.expectedCashAmount !== undefined
        ? Number(transfer.expectedCashAmount)
        : 0;

    if (
      transfer.status === CashTransferStatus.PENDING ||
      transfer.status === CashTransferStatus.APPROVED
    ) {
      try {
        const summary = await this.calculateSessionSummary(transfer.cashSessionId);
        liveExpectedCash = summary.expectedCashAmount;
      } catch {
        // Keep stored expectedCashAmount if session summary lookup fails in partial mocks
      }
    }

    return {
      ...this.sanitizeTransfer(transfer),
      liveExpectedCashAmount: liveExpectedCash,
    };
  }

  async confirmDelivery(
    id: string,
    dto: ConfirmDeliveryCashTransferDto,
    user: any,
    businessId = 'default',
  ) {
    if (!user || !user.id) {
      throw new UnauthorizedException('Debe iniciar sesión para confirmar la entrega de caja.');
    }

    const transfer = await (this.prisma as any).cashTransfer.findUnique({
      where: { id },
      include: this.getTransferIncludes(),
    });

    if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
      throw new NotFoundException('Solicitud de transferencia de caja no encontrada.');
    }

    if (transfer.status === CashTransferStatus.COMPLETED) {
      throw new ConflictException('Esta transferencia ya fue completada anteriormente (RN30).');
    }
    if (
      transfer.status === CashTransferStatus.REJECTED ||
      transfer.status === CashTransferStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `No se puede confirmar la entrega de una transferencia en estado ${transfer.status}.`,
      );
    }

    // RN10: Validar que quien confirma la entrega sea el cajero saliente (por sesión activa o contraseña autenticada)
    if (user.id !== transfer.fromUserId) {
      if (dto?.cashierPassword && (this.prisma as any).user) {
        const outgoingUser = await this.prisma.user.findUnique({
          where: { id: transfer.fromUserId },
        });
        const storedHash =
          (outgoingUser as any)?.passwordHash || outgoingUser?.password;
        const isValid =
          outgoingUser &&
          storedHash &&
          (await bcrypt.compare(dto.cashierPassword, storedHash));
        if (!isValid) {
          throw new ForbiddenException(
            'La contraseña del cajero saliente es incorrecta. No se pudo autenticar la entrega (RN10).',
          );
        }
      } else {
        throw new ForbiddenException(
          'Solo el cajero responsable actual puede confirmar la entrega de la caja (RN10).',
        );
      }
    }

    if (transfer.deliveryConfirmedAt) {
      throw new ConflictException(
        'La entrega de esta caja ya fue confirmada previamente por el cajero saliente.',
      );
    }

    const summary = await this.calculateSessionSummary(transfer.cashSessionId);

    const updated = await (this.prisma as any).cashTransfer.update({
      where: { id },
      data: {
        deliveryConfirmedAt: new Date(),
        deliveryConfirmedByUserId: transfer.fromUserId,
        expectedCashAmount: new Prisma.Decimal(summary.expectedCashAmount),
        ...(dto?.notes?.trim()
          ? {
            observations: transfer.observations
              ? `${transfer.observations} | Entrega: ${dto.notes.trim()}`
              : dto.notes.trim(),
          }
          : {}),
      },
      include: this.getTransferIncludes(),
    });

    await this.auditService.logAudit(
      transfer.fromUserId,
      transfer.fromUser?.name || user.name || 'Cajero',
      user.role || 'Cajero',
      'CASH_TRANSFER_DELIVERY_CONFIRMED',
      `Cajero saliente ${transfer.fromUser?.name || transfer.fromUserId} confirmó la entrega de la caja en solicitud ${transfer.requestNumber}. Saldo esperado: S/ ${summary.expectedCashAmount.toFixed(2)}`,
      updated.id,
    );

    return this.sanitizeTransfer(updated);
  }

  async approveCashTransfer(
    id: string,
    dto: ApproveCashTransferDto,
    user: any,
    businessId = 'default',
  ) {
    if (!user || !user.id) {
      throw new UnauthorizedException('No autenticado.');
    }

    const userPermissions: string[] = user.permissions || [];
    const hasApprovalPermission =
      user.role === 'Administrador' ||
      userPermissions.includes('cash.approve_transfers') ||
      userPermissions.includes('CAJA_APROBAR_TRANSFERENCIAS');

    if (!hasApprovalPermission) {
      throw new ForbiddenException(
        'Solo un usuario con rol Administrador o con permiso CAJA_APROBAR_TRANSFERENCIAS puede autorizar transferencias de caja (RN06, RN09, RN24).',
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const transfer = await (tx as any).cashTransfer.findUnique({
        where: { id },
        include: this.getTransferIncludes(),
      });

      if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
        throw new NotFoundException('Solicitud de transferencia no encontrada.');
      }

      // RN30 & CP16: Evitar doble aprobación o procesar solicitud no pendiente
      if (transfer.status !== CashTransferStatus.PENDING) {
        throw new ConflictException('Esta solicitud ya fue procesada.');
      }

      // RN19: Verificar que la sesión de caja continúe abierta
      const session = await tx.cashSession.findUnique({
        where: { id: transfer.cashSessionId },
        include: { cashRegister: true, store: true },
      });
      if (!session || session.status !== CashSessionStatus.OPEN) {
        throw new BadRequestException(
          'La caja ya no se encuentra abierta.',
        );
      }

      // Verificar que la caja siga siendo la misma
      if (session.cashRegisterId !== transfer.cashRegisterId) {
        throw new BadRequestException('La caja asociada a la sesión ha cambiado.');
      }

      // Verificar que no haya otra transferencia ya aprobada para esta sesión
      const otherApproved = await (tx as any).cashTransfer.findFirst({
        where: {
          cashSessionId: session.id,
          id: { not: transfer.id },
          status: { in: [CashTransferStatus.APPROVED, CashTransferStatus.COMPLETED] },
        },
      });
      if (otherApproved) {
        throw new ConflictException(
          'Ya existe otra transferencia aprobada para esta sesión de caja.',
        );
      }

      const summary = await this.calculateSessionSummary(transfer.cashSessionId);
      const expectedCash = summary.expectedCashAmount;

      let withoutArqueo = false;
      let noArqueoReason: string | null = null;
      let pendingIncident = false;
      let countedCash: number | null = null;
      let difference: number | null = null;
      let arqueoObservations: string | null =
        dto.arqueoObservations?.trim() ||
        dto.observations?.trim() ||
        dto.authorizationNotes?.trim() ||
        transfer.differenceNotes ||
        null;

      // RN17 & CP12: Opción "Recepción sin arqueo" en transferencias excepcionales
      if (dto.skipArqueo) {
        if (transfer.modality !== CashTransferModality.EXCEPTIONAL) {
          throw new BadRequestException(
            'La recepción sin arqueo únicamente está permitida en transferencias excepcionales (RN17).',
          );
        }
        if (!dto.noArqueoReason || !dto.noArqueoReason.trim()) {
          throw new BadRequestException(
            'Debe registrar el motivo obligatorio para autorizar una recepción sin arqueo (RN17).',
          );
        }
        withoutArqueo = true;
        noArqueoReason = dto.noArqueoReason.trim();
        pendingIncident = true;
      } else if (dto.countedCashAmount !== undefined && dto.countedCashAmount !== null) {
        countedCash = Math.round(Number(dto.countedCashAmount) * 100) / 100;
        difference = Math.round((countedCash - expectedCash) * 100) / 100;

        // RN16 & CP10/CP11: Si existe diferencia de efectivo, la observación es obligatoria
        if (difference !== 0 && !arqueoObservations) {
          throw new BadRequestException(
            'Existe una diferencia de efectivo en el arqueo. Es obligatorio registrar una observación (RN16).',
          );
        }
      } else if (dto.countedAmount !== undefined && dto.countedAmount !== null) {
        countedCash = Math.round(Number(dto.countedAmount) * 100) / 100;
        difference = Math.round((countedCash - expectedCash) * 100) / 100;

        if (difference !== 0 && !arqueoObservations) {
          throw new BadRequestException(
            'Existe una diferencia de efectivo en el arqueo. Es obligatorio registrar una observación (RN16).',
          );
        }
      } else if (
        transfer.countedCashAmount !== null &&
        transfer.countedCashAmount !== undefined
      ) {
        countedCash = Math.round(Number(transfer.countedCashAmount) * 100) / 100;
        difference = Math.round((countedCash - expectedCash) * 100) / 100;
        if (difference !== 0 && !arqueoObservations) {
          throw new BadRequestException(
            'Existe una diferencia de efectivo en el arqueo. Es obligatorio registrar una observación (RN16).',
          );
        }
      }

      const now = new Date();
      let closedFromShiftId: string | null = transfer.fromShiftId || null;
      let newShiftId: string | null = null;

      if (tx.cashShift) {
        const activeShift = await tx.cashShift.findFirst({
          where: {
            cashSessionId: session.id,
            status: CashShiftStatus.ACTIVE,
          },
        });

        if (activeShift) {
          closedFromShiftId = activeShift.id;
          const shiftUpdateData: Prisma.CashShiftUpdateInput = {
            status: CashShiftStatus.TRANSFERRED,
            endedAt: now,
            expectedBalance: new Prisma.Decimal(expectedCash),
            countedBalance:
              countedCash !== null ? new Prisma.Decimal(countedCash) : null,
            deliveredBalance:
              countedCash !== null ? new Prisma.Decimal(countedCash) : null,
            differenceAmount:
              difference !== null ? new Prisma.Decimal(difference) : null,
            notes:
              arqueoObservations ||
              (withoutArqueo
                ? `Recepción sin arqueo (RN17): ${noArqueoReason}`
                : activeShift.notes),
          };
          await tx.cashShift.update({
            where: { id: activeShift.id },
            data: shiftUpdateData,
          });
        }

        const existingShiftsCount = await tx.cashShift.count({
          where: { cashSessionId: session.id },
        });

        const shiftCreateData: Prisma.CashShiftUncheckedCreateInput = {
          businessId,
          cashSessionId: session.id,
          cashRegisterId: session.cashRegisterId,
          storeId: session.storeId,
          userId: transfer.toUserId,
          shiftNumber: existingShiftsCount + 1,
          startedAt: now,
          receivedBalance: new Prisma.Decimal(countedCash !== null ? countedCash : expectedCash),
          status: CashShiftStatus.ACTIVE,
          notes: `Inicio de turno por transferencia #${transfer.transferNumber || transfer.requestNumber || transfer.id} (${transfer.modality})${withoutArqueo ? ' - Sin arqueo pendiente' : ''}`,
        };

        const newShift = await tx.cashShift.create({
          data: shiftCreateData,
        });
        newShiftId = newShift.id;
      }

      // Transferir responsabilidad operativa al solicitante (toUserId) manteniendo openedByUserId intacto
      await tx.cashSession.update({
        where: { id: session.id },
        data: {
          currentResponsibleUserId: transfer.toUserId,
          ...(newShiftId ? { activeShiftId: newShiftId } : {}),
          status: CashSessionStatus.OPEN,
        } as any,
      });

      const updated = await (tx as any).cashTransfer.update({
        where: { id },
        data: {
          status: CashTransferStatus.APPROVED,
          authorizedByUserId: user.id,
          authorizedAt: now,
          expectedCashAmount: new Prisma.Decimal(expectedCash),
          countedCashAmount: countedCash !== null ? new Prisma.Decimal(countedCash) : null,
          differenceAmount: difference !== null ? new Prisma.Decimal(difference) : null,
          differenceNotes: arqueoObservations,
          arqueoPerformed: !withoutArqueo && countedCash !== null,
          noArqueoJustification: withoutArqueo ? noArqueoReason : null,
          pendingIncident: withoutArqueo,
          fromShiftId: closedFromShiftId,
          ...(newShiftId ? { toShiftId: newShiftId } : {}),
        },
        include: this.getTransferIncludes(),
      });

      const arqueoAuditDetail = withoutArqueo
        ? `Recepción SIN ARQUEO (Incidencia pendiente). Motivo: ${noArqueoReason}`
        : countedCash !== null
          ? `Esperado: S/ ${expectedCash.toFixed(2)}, Contado: S/ ${(countedCash ?? 0).toFixed(2)}, Diferencia: S/ ${(difference ?? 0).toFixed(2)}`
          : `Aprobación directa. Esperado: S/ ${expectedCash.toFixed(2)}`;

      await this.auditService.logAudit(
        user.id,
        user.name || 'Administrador',
        user.role || 'Administrador',
        'CASH_TRANSFER_APPROVED',
        `Transferencia ${transfer.transferNumber || transfer.requestNumber} (${transfer.modality}) AUTORIZADA por ${user.name || user.id}. cashSessionId: ${session.id}, cashRegisterId: ${session.cashRegisterId}, fromUserId: ${transfer.fromUserId}, toUserId: ${transfer.toUserId}, approvedBy: ${user.id}, fecha: ${now.toISOString()}. ${arqueoAuditDetail}`,
        updated.id,
      );

      return {
        ...this.sanitizeTransfer(updated),
        approvedBy: { id: user.id, name: user.name, email: user.email },
        approvedAt: now,
        message: 'Solicitud de transferencia aprobada exitosamente. Responsabilidad operativa transferida.',
        differenceStatus:
          withoutArqueo
            ? 'SIN_ARQUEO'
            : difference === 0
              ? 'SIN_DIFERENCIAS'
              : (difference || 0) > 0
                ? 'SOBRANTE'
                : 'FALTANTE',
      };
    });
  }

  async rejectCashTransfer(
    id: string,
    dto: RejectCashTransferDto,
    user: any,
    businessId = 'default',
  ) {
    if (!user || !user.id) {
      throw new UnauthorizedException('No autenticado.');
    }

    const userPermissions: string[] = user.permissions || [];
    const hasApprovalPermission =
      user.role === 'Administrador' ||
      userPermissions.includes('cash.approve_transfers') ||
      userPermissions.includes('CAJA_APROBAR_TRANSFERENCIAS');

    if (!hasApprovalPermission) {
      throw new ForbiddenException(
        'Solo un usuario con rol Administrador o con permiso CAJA_APROBAR_TRANSFERENCIAS puede rechazar solicitudes de transferencia (RN24).',
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const transfer = await (tx as any).cashTransfer.findUnique({
        where: { id },
        include: this.getTransferIncludes(),
      });

      if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
        throw new NotFoundException('Solicitud de transferencia no encontrada.');
      }

      // Si ya fue procesada (aprobada, completada, rechazada o cancelada)
      if (transfer.status !== CashTransferStatus.PENDING) {
        throw new ConflictException('Esta solicitud ya fue procesada.');
      }

      const rejectionReason = dto.rejectionReason?.trim() || dto.reason?.trim() || null;
      const now = new Date();

      // RN21 & CP05: Una transferencia rechazada no modifica al responsable de la caja
      const updated = await (tx as any).cashTransfer.update({
        where: { id },
        data: {
          status: CashTransferStatus.REJECTED,
          authorizedByUserId: user.id,
          authorizedAt: now,
          rejectionReason,
        },
        include: this.getTransferIncludes(),
      });

      await this.auditService.logAudit(
        user.id,
        user.name || 'Administrador',
        user.role || 'Administrador',
        'CASH_TRANSFER_REJECTED',
        `Transferencia ${transfer.transferNumber || transfer.requestNumber} RECHAZADA por ${user.name || user.id}. cashSessionId: ${transfer.cashSessionId}, cashRegisterId: ${transfer.cashRegisterId}, fromUserId: ${transfer.fromUserId}, toUserId: ${transfer.toUserId}, rejectedBy: ${user.id}, motivo: ${rejectionReason || 'Sin motivo'}, fecha: ${now.toISOString()}. El cajero responsable sigue siendo ${transfer.fromUser?.name || transfer.fromUserId}.`,
        updated.id,
      );

      return {
        ...this.sanitizeTransfer(updated),
        rejectedBy: { id: user.id, name: user.name, email: user.email },
        rejectedAt: now,
        message: 'Solicitud de transferencia rechazada.',
      };
    });
  }

  async cancelCashTransfer(
    id: string,
    dto: CancelCashTransferDto,
    user: any,
    businessId = 'default',
  ) {
    if (!user || !user.id) {
      throw new UnauthorizedException('No autenticado.');
    }

    const transfer = await (this.prisma as any).cashTransfer.findUnique({
      where: { id },
      include: this.getTransferIncludes(),
    });

    if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
      throw new NotFoundException('Solicitud de transferencia no encontrada.');
    }

    // RN23: Las transferencias completadas deben conservarse en el historial y no pueden eliminarse ni cancelarse
    if (transfer.status === CashTransferStatus.COMPLETED) {
      throw new BadRequestException(
        'Las transferencias completadas se conservan en el historial y no pueden ser canceladas ni eliminadas (RN23).',
      );
    }

    if (
      transfer.status === CashTransferStatus.REJECTED ||
      transfer.status === CashTransferStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `La transferencia ya se encuentra en estado ${transfer.status}.`,
      );
    }

    const isParticipant =
      user.id === transfer.requestedByUserId ||
      user.id === transfer.fromUserId ||
      user.id === transfer.toUserId ||
      user.role === 'Administrador';

    if (!isParticipant) {
      throw new ForbiddenException(
        'No tienes permisos para cancelar esta solicitud de transferencia.',
      );
    }

    // RN22: Una transferencia cancelada no modifica al responsable de la caja
    const updated = await (this.prisma as any).cashTransfer.update({
      where: { id },
      data: {
        status: CashTransferStatus.CANCELLED,
        cancelledAt: new Date(),
        rejectionReason:
          dto?.cancellationReason?.trim() || `Cancelada por ${user.name || user.id}`,
      },
      include: this.getTransferIncludes(),
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Usuario',
      user.role || 'Cajero',
      'CASH_TRANSFER_CANCELLED',
      `Transferencia ${transfer.requestNumber} CANCELADA por ${user.name || user.id}. El responsable de la caja no fue modificado.`,
      updated.id,
    );

    return this.sanitizeTransfer(updated);
  }

  async confirmReception(
    id: string,
    dto: ConfirmReceptionCashTransferDto,
    user: any,
    businessId = 'default',
  ) {
    if (!user || !user.id) {
      throw new UnauthorizedException('Debe iniciar sesión para confirmar la recepción de caja.');
    }

    const transfer = await (this.prisma as any).cashTransfer.findUnique({
      where: { id },
      include: this.getTransferIncludes(),
    });

    if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
      throw new NotFoundException('Solicitud de transferencia de caja no encontrada.');
    }

    // RN30 & CP16: Evitar que una solicitud se complete dos veces
    if (transfer.status === CashTransferStatus.COMPLETED) {
      throw new ConflictException(
        'Esta transferencia de caja ya fue completada anteriormente (RN30).',
      );
    }

    if (
      transfer.status === CashTransferStatus.REJECTED ||
      transfer.status === CashTransferStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `No se puede confirmar la recepción de una transferencia en estado ${transfer.status}.`,
      );
    }

    // Validar que quien confirma la recepción sea el cajero receptor asignado (RN07, RN10, Sección 10)
    if (user.id !== transfer.toUserId) {
      throw new ForbiddenException(
        'Solo el cajero receptor designado en la solicitud puede confirmar la recepción de la caja.',
      );
    }

    // Validar reglas según modalidad antes de ejecutar el cambio de turno
    if (transfer.modality === CashTransferModality.EXCEPTIONAL) {
      // RN09 & CP06: Las transferencias excepcionales requieren autorización administrativa previa
      if (transfer.status !== CashTransferStatus.APPROVED || !transfer.authorizedByUserId) {
        throw new ForbiddenException(
          'Las transferencias excepcionales requieren autorización administrativa antes de confirmar la recepción (RN09).',
        );
      }
    } else {
      // Modalidad NORMAL (RN10, RN15, RN16)
      if (!transfer.deliveryConfirmedAt && transfer.status !== CashTransferStatus.APPROVED) {
        throw new BadRequestException(
          'En una transferencia normal, el cajero saliente debe confirmar primero la entrega de la caja (RN10).',
        );
      }
    }

    const liveSummary = await this.calculateSessionSummary(transfer.cashSessionId);
    const liveExpectedCash = liveSummary.expectedCashAmount;

    let expectedCashVal =
      transfer.status === CashTransferStatus.APPROVED &&
        transfer.expectedCashAmount !== null &&
        transfer.expectedCashAmount !== undefined
        ? Number(transfer.expectedCashAmount)
        : liveExpectedCash;

    let countedCashVal: number | null = null;
    let differenceVal: number | null = null;
    const arqueoObs =
      dto.arqueoObservations?.trim() ||
      dto.observations?.trim() ||
      transfer.arqueoObservations ||
      null;

    const isWithoutArqueo =
      Boolean(transfer.withoutArqueo) ||
      Boolean(transfer.noArqueoJustification) ||
      Boolean(transfer.noArqueoReason) ||
      transfer.arqueoPerformed === false;

    if (isWithoutArqueo) {
      countedCashVal = null;
      differenceVal = null;
    } else {
      if (dto.countedCashAmount !== undefined && dto.countedCashAmount !== null) {
        countedCashVal = Math.round(Number(dto.countedCashAmount) * 100) / 100;
      } else if (
        transfer.countedCashAmount !== null &&
        transfer.countedCashAmount !== undefined
      ) {
        countedCashVal = Math.round(Number(transfer.countedCashAmount) * 100) / 100;
      } else {
        throw new BadRequestException(
          'Debe ingresar el saldo contado en el arqueo de recepción (RN15).',
        );
      }

      differenceVal = Math.round((countedCashVal - expectedCashVal) * 100) / 100;

      // RN16 & CP10/CP11: Si existe diferencia de efectivo, exigir observación y autorización administrativa
      if (differenceVal !== 0) {
        if (!arqueoObs) {
          throw new BadRequestException(
            'Existe una diferencia de efectivo en el arqueo de recepción. Es obligatorio registrar una observación (RN16).',
          );
        }

        if (transfer.status !== CashTransferStatus.APPROVED || !transfer.authorizedByUserId) {
          // Persistir el arqueo registrado por el receptor para que el Administrador pueda autorizar la diferencia
          await (this.prisma as any).cashTransfer.update({
            where: { id },
            data: {
              expectedCashAmount: new Prisma.Decimal(expectedCashVal),
              countedCashAmount: new Prisma.Decimal(countedCashVal),
              differenceAmount: new Prisma.Decimal(differenceVal),
              cancellationReason:
                transfer.rejectionReason || transfer.cancellationReason || null,
              arqueoObservations: arqueoObs,
            },
          });

          throw new ForbiddenException(
            `Se detectó una diferencia de efectivo de S/ ${differenceVal.toFixed(2)} en el arqueo. Se ha registrado el arqueo y se requiere autorización administrativa antes de completar la recepción (RN16).`,
          );
        }
      }
    }

    // RN25: Ejecutar el cambio de turno de manera atómica y transaccional
    const result = await this.prisma.$transaction(async (tx) => {
      const currentTransfer = await (tx as any).cashTransfer.findUnique({
        where: { id },
      });
      if (!currentTransfer || currentTransfer.status === CashTransferStatus.COMPLETED) {
        throw new ConflictException(
          'Esta solicitud de transferencia ya fue completada anteriormente (RN30).',
        );
      }

      const session = await tx.cashSession.findUnique({
        where: { id: transfer.cashSessionId },
        include: { cashRegister: true, store: true },
      });

      if (!session || session.status !== CashSessionStatus.OPEN) {
        throw new BadRequestException(
          'No se puede completar la transferencia porque la sesión de caja no está abierta (RN19).',
        );
      }

      const currentResponsibleId =
        (session as any).currentResponsibleUserId || session.openedByUserId;
      if (
        currentResponsibleId !== transfer.fromUserId &&
        currentResponsibleId !== transfer.toUserId
      ) {
        throw new ConflictException(
          'El responsable actual de la caja cambió durante el proceso. No se puede completar esta transferencia.',
        );
      }

      const now = new Date();
      let closedFromShiftId: string | null = transfer.fromShiftId || null;
      let newShiftId: string | null = null;

      if (tx.cashShift) {
        // 1. Finalizar el turno activo del cajero A si sigue activo (RN03, RN25, RN29)
        const activeShift = await tx.cashShift.findFirst({
          where: {
            cashSessionId: session.id,
            status: CashShiftStatus.ACTIVE,
          },
        });

        if (activeShift && activeShift.userId === transfer.fromUserId) {
          closedFromShiftId = activeShift.id;
          const shiftTransferredData: Prisma.CashShiftUpdateInput = {
            status: CashShiftStatus.TRANSFERRED,
            endedAt: now,
            expectedBalance: new Prisma.Decimal(expectedCashVal),
            countedBalance:
              countedCashVal !== null ? new Prisma.Decimal(countedCashVal) : null,
            deliveredBalance:
              countedCashVal !== null ? new Prisma.Decimal(countedCashVal) : null,
            differenceAmount:
              differenceVal !== null ? new Prisma.Decimal(differenceVal) : null,
            notes: arqueoObs || activeShift.notes,
          };
          await tx.cashShift.update({
            where: { id: activeShift.id },
            data: shiftTransferredData,
          });
        } else if (activeShift && activeShift.userId === transfer.toUserId) {
          newShiftId = activeShift.id;
        }

        // 2. Crear el nuevo turno activo para el cajero B si no fue creado previamente
        if (!newShiftId) {
          const existingShiftsCount = await tx.cashShift.count({
            where: { cashSessionId: session.id },
          });

          const newShiftData: Prisma.CashShiftUncheckedCreateInput = {
            businessId,
            cashSessionId: session.id,
            cashRegisterId: session.cashRegisterId,
            storeId: session.storeId,
            userId: transfer.toUserId,
            shiftNumber: existingShiftsCount + 1,
            startedAt: now,
            receivedBalance: new Prisma.Decimal(expectedCashVal),
            status: CashShiftStatus.ACTIVE,
            notes: `Inicio de turno por transferencia ${transfer.requestNumber} (${transfer.modality})`,
          };
          const newShift = await tx.cashShift.create({
            data: newShiftData,
          });
          newShiftId = newShift.id;
        }
      }

      // 3. Actualizar la sesión de caja manteniendo status OPEN (RN13, RN25)
      await tx.cashSession.update({
        where: { id: session.id },
        data: {
          currentResponsibleUserId: transfer.toUserId,
          ...(newShiftId ? { activeShiftId: newShiftId } : {}),
          status: CashSessionStatus.OPEN,
        } as any,
      });

      // 4. Marcar la transferencia como COMPLETED (RN08, RN23, RN30)
      const completedTransfer = await (tx as any).cashTransfer.update({
        where: { id },
        data: {
          status: CashTransferStatus.COMPLETED,
          fromShiftId: closedFromShiftId,
          toShiftId: newShiftId,
          expectedCashAmount: new Prisma.Decimal(expectedCashVal),
          countedCashAmount:
            countedCashVal !== null ? new Prisma.Decimal(countedCashVal) : null,
          differenceAmount:
            differenceVal !== null ? new Prisma.Decimal(differenceVal) : null,
          differenceNotes: arqueoObs || transfer.differenceNotes,
          arqueoPerformed: countedCashVal !== null || Boolean(transfer.countedCashAmount),
          completedAt: now,
        },
        include: this.getTransferIncludes(),
      });

      return completedTransfer;
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Cajero',
      user.role || 'Cajero',
      'CASH_TRANSFER_COMPLETED',
      `Transferencia ${result.requestNumber} (${result.modality}) COMPLETADA. Nuevo responsable activo: ${result.toUser?.name || result.toUserId} (Anterior: ${result.fromUser?.name || result.fromUserId}). La sesión de caja permanece ABIERTA.`,
      result.id,
    );

    const updatedSession = await this.getSessionById(transfer.cashSessionId, businessId);

    return {
      ...this.sanitizeTransfer(result),
      session: updatedSession,
      message:
        'Transferencia completada correctamente. Ahora eres el responsable de la caja y puedes continuar registrando ventas.',
    };
  }

  async resolveTransferIncident(
    id: string,
    dto: ResolveTransferIncidentDto,
    user: any,
    businessId = 'default',
  ) {
    if (!user || user.role !== 'Administrador') {
      throw new ForbiddenException(
        'Solo un Administrador puede resolver incidencias pendientes de arqueo.',
      );
    }

    const transfer = await (this.prisma as any).cashTransfer.findUnique({
      where: { id },
      include: this.getTransferIncludes(),
    });

    if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
      throw new NotFoundException('Transferencia no encontrada.');
    }

    if (!transfer.pendingIncident) {
      throw new BadRequestException(
        'Esta transferencia no tiene una incidencia pendiente de revisión.',
      );
    }

    const resolutionNotes = dto.resolutionNotes?.trim();
    if (!resolutionNotes) {
      throw new BadRequestException('Debe ingresar las notas de resolución de la incidencia.');
    }

    let countedCashVal: number | null =
      transfer.countedCashAmount !== null && transfer.countedCashAmount !== undefined
        ? Number(transfer.countedCashAmount)
        : null;
    let differenceVal: number | null =
      transfer.differenceAmount !== null && transfer.differenceAmount !== undefined
        ? Number(transfer.differenceAmount)
        : null;

    if (dto.countedCashAmount !== undefined && dto.countedCashAmount !== null) {
      countedCashVal = Math.round(Number(dto.countedCashAmount) * 100) / 100;
      const expectedCashVal = Number(transfer.expectedCashAmount || 0);
      differenceVal = Math.round((countedCashVal - expectedCashVal) * 100) / 100;
    }

    const updated = await (this.prisma as any).cashTransfer.update({
      where: { id },
      data: {
        pendingIncident: false,
        incidentResolved: true,
        incidentResolutionNotes: resolutionNotes,
        ...(countedCashVal !== null
          ? {
            countedCashAmount: new Prisma.Decimal(countedCashVal),
            arqueoPerformed: true,
          }
          : {}),
        ...(differenceVal !== null
          ? { differenceAmount: new Prisma.Decimal(differenceVal) }
          : {}),
      },
      include: this.getTransferIncludes(),
    });

    await this.auditService.logAudit(
      user.id,
      user.name || 'Administrador',
      user.role || 'Administrador',
      'CASH_TRANSFER_INCIDENT_RESOLVED',
      `Incidencia de arqueo resuelta en transferencia ${transfer.requestNumber}. Notas: ${resolutionNotes}`,
      updated.id,
    );

    return this.sanitizeTransfer(updated);
  }
}
