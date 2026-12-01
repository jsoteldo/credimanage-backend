"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CashService = exports.DEFAULT_RECEIPT_CONFIG = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const audit_service_1 = require("../audit/audit.service");
const settings_service_1 = require("../settings/settings.service");
const client_1 = require("@prisma/client");
const bcrypt = __importStar(require("bcryptjs"));
exports.DEFAULT_RECEIPT_CONFIG = {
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
let CashService = class CashService {
    prisma;
    auditService;
    settingsService;
    constructor(prisma, auditService, settingsService) {
        this.prisma = prisma;
        this.auditService = auditService;
        this.settingsService = settingsService;
    }
    async createCashRegister(dto, user, businessId = 'default') {
        const store = await this.prisma.location.findFirst({
            where: { id: dto.storeId, businessId, active: true },
        });
        if (!store) {
            throw new common_1.NotFoundException('La tienda especificada no existe o está inactiva');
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
            throw new common_1.ConflictException(`Ya existe una caja con el código "${dto.code}" en esta tienda`);
        }
        const register = await this.prisma.cashRegister.create({
            data: {
                businessId,
                storeId: dto.storeId,
                code: dto.code.trim().toUpperCase(),
                name: dto.name.trim(),
                status: dto.status || client_1.CashRegisterStatus.ACTIVE,
            },
            include: {
                store: { select: { id: true, name: true, code: true } },
            },
        });
        await this.auditService.logAudit(user.id, user.name || 'Usuario', user.role || 'Administrador', 'CAJA_CREADA', `Caja ${register.name} (${register.code}) creada en tienda ${store.name}`, register.id);
        return register;
    }
    async getCashRegisters(storeId, businessId = 'default') {
        const where = { businessId };
        if (storeId) {
            where.storeId = storeId;
        }
        const registers = await this.prisma.cashRegister.findMany({
            where,
            include: {
                store: { select: { id: true, name: true, code: true } },
                sessions: {
                    where: { status: client_1.CashSessionStatus.OPEN },
                    include: {
                        openedByUser: { select: { id: true, name: true, email: true } },
                        currentResponsibleUser: { select: { id: true, name: true, email: true } },
                    },
                    take: 1,
                },
            },
            orderBy: [{ store: { name: 'asc' } }, { code: 'asc' }],
        });
        return registers.map((reg) => {
            const activeSession = reg.sessions?.[0] || null;
            return {
                ...reg,
                activeSession: activeSession
                    ? {
                        ...this.sanitizeSession(activeSession),
                        currentResponsibleUserId: activeSession.currentResponsibleUserId || activeSession.openedByUserId,
                        currentResponsibleUser: activeSession.currentResponsibleUser || activeSession.openedByUser || null,
                    }
                    : null,
            };
        });
    }
    async updateCashRegister(id, dto, user, businessId = 'default') {
        const register = await this.prisma.cashRegister.findUnique({
            where: { id },
            include: { store: true },
        });
        if (!register || register.businessId !== businessId) {
            throw new common_1.NotFoundException('Caja no encontrada');
        }
        if (dto.status === client_1.CashRegisterStatus.INACTIVE) {
            const openSession = await this.prisma.cashSession.findFirst({
                where: { cashRegisterId: id, status: client_1.CashSessionStatus.OPEN },
            });
            if (openSession) {
                throw new common_1.BadRequestException('No puedes desactivar esta caja porque tiene un turno abierto.');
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
                    throw new common_1.ConflictException(`Ya existe una caja con el código "${dto.code}" en esta tienda`);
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
        await this.auditService.logAudit(user.id, user.name || 'Usuario', user.role || 'Administrador', 'CAJA_ACTUALIZADA', `Caja ${updated.name} (${updated.code}) actualizada. Estado: ${updated.status}`, updated.id);
        return updated;
    }
    async getCurrentSession(user, storeId, businessId = 'default') {
        const where = {
            businessId,
            status: client_1.CashSessionStatus.OPEN,
        };
        if (storeId) {
            where.storeId = storeId;
        }
        const includeObj = {
            cashRegister: true,
            store: { select: { id: true, name: true, code: true } },
            openedByUser: { select: { id: true, name: true, email: true } },
            currentResponsibleUser: { select: { id: true, name: true, email: true } },
        };
        let session = null;
        if (this.prisma.cashSession?.findMany) {
            const allOpen = await this.prisma.cashSession.findMany({
                where,
                include: includeObj,
                orderBy: { openedAt: 'desc' },
            });
            const filtered = (allOpen || []).filter((s) => s.status === client_1.CashSessionStatus.OPEN &&
                (!storeId || s.storeId === storeId) &&
                (!businessId || !s.businessId || s.businessId === businessId));
            session =
                filtered.find((s) => user?.id &&
                    (s.currentResponsibleUserId || s.openedByUserId) === user.id) ||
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
        let activeTransfer = null;
        if (this.prisma.cashTransfer) {
            activeTransfer = await this.prisma.cashTransfer.findFirst({
                where: {
                    cashSessionId: session.id,
                    status: { in: [client_1.CashTransferStatus.PENDING, client_1.CashTransferStatus.APPROVED] },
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
        const effectiveResponsibleId = session.currentResponsibleUserId || session.openedByUserId || null;
        const effectiveResponsibleUser = session.currentResponsibleUser || session.openedByUser || null;
        const isAssignedToCurrentUser = Boolean(!effectiveResponsibleId ||
            (user?.id && effectiveResponsibleId === user.id));
        return {
            ...this.sanitizeSession(session),
            currentResponsibleUserId: effectiveResponsibleId,
            currentResponsibleUser: effectiveResponsibleUser,
            isAssignedToCurrentUser,
            activeTransfer: activeTransfer ? this.sanitizeTransfer(activeTransfer) : null,
            summary,
        };
    }
    sanitizeTransfer(transfer) {
        if (!transfer)
            return transfer;
        const reqNum = transfer.transferNumber || transfer.requestNumber || '';
        const isWithoutArqueo = Boolean(transfer.noArqueoJustification) ||
            Boolean(transfer.noArqueoReason) ||
            transfer.withoutArqueo === true ||
            transfer.arqueoPerformed === false;
        return {
            ...transfer,
            requestNumber: reqNum,
            transferNumber: reqNum,
            deliveryConfirmedBy: transfer.deliveryConfirmedByUser || transfer.deliveryConfirmedBy || null,
            withoutArqueo: isWithoutArqueo,
            noArqueoReason: transfer.noArqueoJustification || transfer.noArqueoReason || null,
            cancellationReason: transfer.rejectionReason || transfer.cancellationReason || null,
            arqueoObservations: transfer.differenceNotes || transfer.arqueoObservations || null,
            expectedCashAmount: transfer.expectedCashAmount !== null && transfer.expectedCashAmount !== undefined
                ? Number(transfer.expectedCashAmount)
                : null,
            countedCashAmount: transfer.countedCashAmount !== null && transfer.countedCashAmount !== undefined
                ? Number(transfer.countedCashAmount)
                : null,
            differenceAmount: transfer.differenceAmount !== null && transfer.differenceAmount !== undefined
                ? Number(transfer.differenceAmount)
                : null,
            approvedBy: transfer.status === 'APPROVED' || transfer.status === 'COMPLETED'
                ? transfer.authorizedByUser || transfer.approvedBy || null
                : null,
            approvedAt: transfer.status === 'APPROVED' || transfer.status === 'COMPLETED'
                ? transfer.authorizedAt || transfer.approvedAt || null
                : null,
            rejectedBy: transfer.status === 'REJECTED'
                ? transfer.authorizedByUser || transfer.rejectedBy || null
                : null,
            rejectedAt: transfer.status === 'REJECTED'
                ? transfer.authorizedAt || transfer.rejectedAt || null
                : null,
        };
    }
    sanitizeShift(shift) {
        if (!shift)
            return shift;
        const initialExpected = Number(shift.receivedBalance ?? shift.initialExpectedCash ?? 0);
        const finalExpected = shift.expectedBalance !== null && shift.expectedBalance !== undefined
            ? Number(shift.expectedBalance)
            : shift.finalExpectedCash !== null && shift.finalExpectedCash !== undefined
                ? Number(shift.finalExpectedCash)
                : null;
        const counted = shift.countedBalance !== null && shift.countedBalance !== undefined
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
            deliveredBalance: shift.deliveredBalance !== null && shift.deliveredBalance !== undefined
                ? Number(shift.deliveredBalance)
                : null,
            differenceAmount: shift.differenceAmount !== null && shift.differenceAmount !== undefined
                ? Number(shift.differenceAmount)
                : null,
        };
    }
    sanitizeSession(session) {
        if (!session)
            return session;
        const effectiveResponsibleId = session.currentResponsibleUserId || session.openedByUserId || null;
        const effectiveResponsibleUser = session.currentResponsibleUser || session.openedByUser || null;
        return {
            ...session,
            currentResponsibleUserId: effectiveResponsibleId,
            ...(effectiveResponsibleUser ? { currentResponsibleUser: effectiveResponsibleUser } : {}),
            openingCashAmount: Number(session.openingCashAmount || 0),
            expectedCashAmount: session.expectedCashAmount !== null && session.expectedCashAmount !== undefined
                ? Number(session.expectedCashAmount)
                : null,
            countedCashAmount: session.countedCashAmount !== null && session.countedCashAmount !== undefined
                ? Number(session.countedCashAmount)
                : null,
            differenceAmount: session.differenceAmount !== null && session.differenceAmount !== undefined
                ? Number(session.differenceAmount)
                : null,
            ...(Array.isArray(session.shifts)
                ? { shifts: session.shifts.map((sh) => this.sanitizeShift(sh)) }
                : {}),
            ...(Array.isArray(session.transfers)
                ? { transfers: session.transfers.map((tr) => this.sanitizeTransfer(tr)) }
                : {}),
        };
    }
    async openSession(dto, user, businessId = 'default') {
        const store = await this.prisma.location.findFirst({
            where: { id: dto.storeId, businessId, active: true },
        });
        if (!store) {
            throw new common_1.NotFoundException('Tienda no encontrada o inactiva');
        }
        const register = await this.prisma.cashRegister.findFirst({
            where: { id: dto.cashRegisterId, storeId: dto.storeId, businessId },
        });
        if (!register) {
            throw new common_1.NotFoundException('Caja no encontrada en la tienda especificada');
        }
        if (register.status !== client_1.CashRegisterStatus.ACTIVE) {
            throw new common_1.BadRequestException('La caja está inactiva y no puede ser abierta');
        }
        const existingRegisterSession = await this.prisma.cashSession.findFirst({
            where: {
                cashRegisterId: dto.cashRegisterId,
                status: client_1.CashSessionStatus.OPEN,
            },
        });
        if (existingRegisterSession) {
            throw new common_1.ConflictException('Esta caja ya cuenta con un turno abierto. Debe cerrarse antes de abrir uno nuevo.');
        }
        const existingUserSession = await this.prisma.cashSession.findFirst({
            where: {
                storeId: dto.storeId,
                openedByUserId: user.id,
                status: client_1.CashSessionStatus.OPEN,
            },
        });
        if (existingUserSession &&
            (existingUserSession.currentResponsibleUserId ||
                existingUserSession.openedByUserId) === user.id) {
            throw new common_1.ConflictException('Ya tienes un turno abierto en esta tienda. Debes cerrarlo antes de abrir otra caja.');
        }
        const openingAmount = Math.round(Number(dto.openingCashAmount) * 100) / 100;
        const newSession = await this.prisma.$transaction(async (tx) => {
            const session = await tx.cashSession.create({
                data: {
                    businessId,
                    cashRegisterId: dto.cashRegisterId,
                    storeId: dto.storeId,
                    openedByUserId: user.id,
                    currentResponsibleUserId: user.id,
                    openingCashAmount: new client_1.Prisma.Decimal(openingAmount),
                    status: client_1.CashSessionStatus.OPEN,
                    notes: dto.notes?.trim() || null,
                },
            });
            let initialShiftId;
            if (tx.cashShift) {
                const shiftData = {
                    businessId,
                    cashSessionId: session.id,
                    cashRegisterId: dto.cashRegisterId,
                    storeId: dto.storeId,
                    userId: user.id,
                    shiftNumber: 1,
                    startedAt: new Date(),
                    receivedBalance: new client_1.Prisma.Decimal(openingAmount),
                    status: client_1.CashShiftStatus.ACTIVE,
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
                    },
                });
            }
            await tx.cashMovement.create({
                data: {
                    businessId,
                    cashSessionId: session.id,
                    storeId: dto.storeId,
                    cashRegisterId: dto.cashRegisterId,
                    type: client_1.CashMovementType.OPENING,
                    paymentMethod: client_1.SalePaymentMethod.CASH,
                    amount: new client_1.Prisma.Decimal(openingAmount),
                    description: 'Apertura de turno (Fondo inicial)',
                    notes: dto.notes?.trim() || null,
                    createdByUserId: user.id,
                    ...(initialShiftId ? { cashShiftId: initialShiftId } : {}),
                },
            });
            return session;
        });
        await this.auditService.logAudit(user.id, user.name || 'Usuario', user.role || 'Cajero', 'CASH_SESSION_OPENED', `Turno abierto en caja ${register.name} (${store.name}) con fondo inicial de S/ ${openingAmount.toFixed(2)}`, newSession.id);
        return this.getSessionById(newSession.id, businessId);
    }
    async calculateSessionSummary(sessionId, txClient) {
        const client = txClient || this.prisma;
        const session = await client.cashSession.findUnique({
            where: { id: sessionId },
            include: {
                movements: true,
            },
        });
        if (!session) {
            throw new common_1.NotFoundException('Sesión de caja no encontrada');
        }
        const openingDec = new client_1.Prisma.Decimal(session.openingCashAmount || 0);
        let cashSalesDec = new client_1.Prisma.Decimal(0);
        let yapeSalesDec = new client_1.Prisma.Decimal(0);
        let plinSalesDec = new client_1.Prisma.Decimal(0);
        let cardSalesDec = new client_1.Prisma.Decimal(0);
        let transferSalesDec = new client_1.Prisma.Decimal(0);
        let cashInDec = new client_1.Prisma.Decimal(0);
        let cashOutDec = new client_1.Prisma.Decimal(0);
        let cashDebtPaymentsDec = new client_1.Prisma.Decimal(0);
        let nonCashDebtPaymentsDec = new client_1.Prisma.Decimal(0);
        let cashLoanPaymentsDec = new client_1.Prisma.Decimal(0);
        let nonCashLoanPaymentsDec = new client_1.Prisma.Decimal(0);
        let cashSaleReversalsDec = new client_1.Prisma.Decimal(0);
        let nonCashSaleReversalsDec = new client_1.Prisma.Decimal(0);
        let closingAdjustmentsDec = new client_1.Prisma.Decimal(0);
        for (const mov of session.movements) {
            const amtDec = new client_1.Prisma.Decimal(mov.amount || 0);
            switch (mov.type) {
                case client_1.CashMovementType.SALE:
                    if (mov.paymentMethod === client_1.SalePaymentMethod.CASH)
                        cashSalesDec = cashSalesDec.plus(amtDec);
                    else if (mov.paymentMethod === client_1.SalePaymentMethod.YAPE)
                        yapeSalesDec = yapeSalesDec.plus(amtDec);
                    else if (mov.paymentMethod === client_1.SalePaymentMethod.PLIN)
                        plinSalesDec = plinSalesDec.plus(amtDec);
                    else if (mov.paymentMethod === client_1.SalePaymentMethod.CARD)
                        cardSalesDec = cardSalesDec.plus(amtDec);
                    else if (mov.paymentMethod === client_1.SalePaymentMethod.TRANSFER)
                        transferSalesDec = transferSalesDec.plus(amtDec);
                    break;
                case client_1.CashMovementType.SALE_REVERSAL:
                    if (mov.paymentMethod === client_1.SalePaymentMethod.CASH)
                        cashSaleReversalsDec = cashSaleReversalsDec.plus(amtDec.abs());
                    else
                        nonCashSaleReversalsDec = nonCashSaleReversalsDec.plus(amtDec.abs());
                    break;
                case client_1.CashMovementType.CASH_IN:
                    cashInDec = cashInDec.plus(amtDec.abs());
                    break;
                case client_1.CashMovementType.CASH_OUT:
                    cashOutDec = cashOutDec.plus(amtDec.abs());
                    break;
                case client_1.CashMovementType.DEBT_PAYMENT:
                    if (mov.paymentMethod === client_1.SalePaymentMethod.CASH)
                        cashDebtPaymentsDec = cashDebtPaymentsDec.plus(amtDec);
                    else
                        nonCashDebtPaymentsDec = nonCashDebtPaymentsDec.plus(amtDec);
                    break;
                case client_1.CashMovementType.LOAN_PAYMENT:
                    if (mov.paymentMethod === client_1.SalePaymentMethod.CASH)
                        cashLoanPaymentsDec = cashLoanPaymentsDec.plus(amtDec);
                    else
                        nonCashLoanPaymentsDec = nonCashLoanPaymentsDec.plus(amtDec);
                    break;
                case client_1.CashMovementType.CLOSING_ADJUSTMENT:
                    closingAdjustmentsDec = closingAdjustmentsDec.plus(amtDec);
                    break;
                default:
                    break;
            }
        }
        const creditSalesPayments = await client.salePayment.findMany({
            where: {
                sale: {
                    cashSessionId: sessionId,
                    status: { not: 'ANULLED' },
                },
                method: client_1.SalePaymentMethod.CREDIT,
            },
        });
        const creditSalesDec = creditSalesPayments.reduce((sum, p) => sum.plus(new client_1.Prisma.Decimal(p.amount || 0)), new client_1.Prisma.Decimal(0));
        const salesCount = await client.sale.count({
            where: {
                cashSessionId: sessionId,
                status: { not: 'ANULLED' },
            },
        });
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
    async checkMovementPermission(user, type) {
        if (!user || !user.id) {
            throw new common_1.UnauthorizedException('No autenticado. Inicie sesión para continuar.');
        }
        if (user.role === 'Administrador') {
            return;
        }
        let permissions = user.permissions || [];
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
                permissions = dbUser.roleEntity.permissions.map((rp) => rp.permission.code);
            }
            else if (dbUser?.role && this.prisma?.role) {
                const role = await this.prisma.role.findUnique({
                    where: { name: dbUser.role },
                    include: { permissions: { include: { permission: true } } },
                });
                if (role?.permissions) {
                    permissions = role.permissions.map((rp) => rp.permission.code);
                }
            }
        }
        if (type === 'CASH_IN') {
            const canIn = permissions.includes('cash.cash_in') ||
                permissions.includes('CAJA_INGRESAR_EFECTIVO');
            if (!canIn) {
                throw new common_1.ForbiddenException('No tienes permiso para registrar ingresos manuales de caja.');
            }
        }
        else if (type === 'CASH_OUT') {
            const canOut = permissions.includes('cash.cash_out') ||
                permissions.includes('CAJA_RETIRAR_EFECTIVO');
            if (!canOut) {
                throw new common_1.ForbiddenException('No tienes permiso para registrar retiros de caja.');
            }
        }
    }
    async addManualMovement(sessionId, dto, user, businessId = 'default') {
        await this.checkMovementPermission(user, dto.type);
        const session = await this.prisma.cashSession.findUnique({
            where: { id: sessionId },
            include: {
                cashRegister: true,
                store: true,
            },
        });
        if (!session || session.businessId !== businessId) {
            throw new common_1.NotFoundException('Sesión de caja no encontrada');
        }
        if (session.status !== client_1.CashSessionStatus.OPEN) {
            throw new common_1.BadRequestException('El turno está cerrado. No se pueden registrar movimientos en una sesión cerrada.');
        }
        const activeResponsibleId = session.currentResponsibleUserId || session.openedByUserId;
        if (activeResponsibleId &&
            user?.id &&
            activeResponsibleId !== user.id &&
            user.role !== 'Administrador') {
            throw new common_1.ForbiddenException('La caja seleccionada se encuentra abierta y asignada a otro usuario. Para continuar operando, debes solicitar una transferencia de caja.');
        }
        const currentSummary = await this.calculateSessionSummary(sessionId);
        const amountVal = Math.round(Math.abs(dto.amount) * 100) / 100;
        const signedAmount = dto.type === 'CASH_OUT' ? -amountVal : amountVal;
        const projectedCash = dto.type === 'CASH_OUT'
            ? Math.round((currentSummary.expectedCashAmount - amountVal) * 100) / 100
            : Math.round((currentSummary.expectedCashAmount + amountVal) * 100) / 100;
        let warning = null;
        if (projectedCash < 0) {
            warning = `Este movimiento dejará la caja con un efectivo esperado negativo de S/ ${projectedCash.toFixed(2)}.`;
        }
        const movement = await this.prisma.cashMovement.create({
            data: {
                businessId,
                cashSessionId: sessionId,
                storeId: session.storeId,
                cashRegisterId: session.cashRegisterId,
                type: dto.type === 'CASH_IN'
                    ? client_1.CashMovementType.CASH_IN
                    : client_1.CashMovementType.CASH_OUT,
                paymentMethod: client_1.SalePaymentMethod.CASH,
                amount: new client_1.Prisma.Decimal(signedAmount),
                description: dto.reason.trim(),
                notes: dto.notes?.trim() || null,
                createdByUserId: user.id,
                ...(session.activeShiftId
                    ? { cashShiftId: session.activeShiftId }
                    : {}),
            },
        });
        await this.auditService.logAudit(user.id, user.name || 'Usuario', user.role || 'Cajero', dto.type === 'CASH_IN' ? 'CASH_IN' : 'CASH_OUT', `${dto.type === 'CASH_IN' ? 'Ingreso' : 'Retiro'} manual de S/ ${amountVal.toFixed(2)} en caja ${session.cashRegister.name}. Motivo: ${dto.reason.trim()}`, movement.id);
        const updatedSummary = await this.calculateSessionSummary(sessionId);
        return {
            movement,
            summary: updatedSummary,
            warning,
        };
    }
    async closeSession(sessionId, dto, user, businessId = 'default') {
        return this.prisma.$transaction(async (tx) => {
            const session = await tx.cashSession.findUnique({
                where: { id: sessionId },
                include: { cashRegister: true, store: true },
            });
            if (!session || session.businessId !== businessId) {
                throw new common_1.NotFoundException('Sesión de caja no encontrada');
            }
            if (session.status === client_1.CashSessionStatus.CLOSED) {
                throw new common_1.ConflictException('Esta caja ya fue cerrada.');
            }
            const activeResponsibleId = session.currentResponsibleUserId || session.openedByUserId;
            if (activeResponsibleId &&
                user?.id &&
                activeResponsibleId !== user.id &&
                user.role !== 'Administrador') {
                throw new common_1.ForbiddenException('No puedes cerrar esta sesión de caja porque el turno activo pertenece a otro cajero.');
            }
            const summary = await this.calculateSessionSummary(sessionId, tx);
            const expectedCashDec = new client_1.Prisma.Decimal(summary.expectedCashAmount);
            const countedCashDec = new client_1.Prisma.Decimal(dto.countedCashAmount);
            const differenceDec = countedCashDec.minus(expectedCashDec);
            const now = new Date();
            if (tx.cashShift) {
                const activeShift = await tx.cashShift.findFirst({
                    where: {
                        cashSessionId: sessionId,
                        status: client_1.CashShiftStatus.ACTIVE,
                    },
                });
                if (activeShift) {
                    const shiftCloseData = {
                        status: client_1.CashShiftStatus.CLOSED,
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
            if (tx.cashTransfer) {
                await tx.cashTransfer.updateMany({
                    where: {
                        cashSessionId: sessionId,
                        status: { in: [client_1.CashTransferStatus.PENDING, client_1.CashTransferStatus.APPROVED] },
                    },
                    data: {
                        status: client_1.CashTransferStatus.CANCELLED,
                        cancelledAt: now,
                        rejectionReason: 'Cancelada automáticamente por cierre definitivo de sesión de caja',
                    },
                });
            }
            const closedSession = await tx.cashSession.update({
                where: { id: sessionId },
                data: {
                    status: client_1.CashSessionStatus.CLOSED,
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
            if (diffNum > 0)
                diffType = `Sobrante (+S/ ${diffNum.toFixed(2)})`;
            else if (diffNum < 0)
                diffType = `Faltante (-S/ ${Math.abs(diffNum).toFixed(2)})`;
            const mappedRole = user?.role === 'Administrador' || user?.role === 'ADMIN'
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
            }
            else {
                await this.auditService.logAudit(user.id, user.name || 'Usuario', mappedRole, 'CASH_SESSION_CLOSED', `Turno cerrado en ${session.cashRegister.name}. Esperado: S/ ${summary.expectedCashAmount.toFixed(2)}, Contado: S/ ${dto.countedCashAmount.toFixed(2)}, Diferencia: ${diffType}`, closedSession.id);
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
    async getSessionById(sessionId, businessId = 'default') {
        const session = await this.prisma.cashSession.findUnique({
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
            },
        });
        if (!session || session.businessId !== businessId) {
            throw new common_1.NotFoundException('Sesión de caja no encontrada');
        }
        const summary = await this.calculateSessionSummary(session.id);
        const rawShifts = Array.isArray(session.shifts) ? session.shifts : [];
        const rawTransfers = Array.isArray(session.transfers) ? session.transfers : [];
        const rawSales = Array.isArray(session.sales) ? session.sales : [];
        const rawMovements = Array.isArray(session.movements) ? session.movements : [];
        const consolidatedShifts = rawShifts.map((sh) => {
            const sanitizedSh = this.sanitizeShift(sh);
            const shiftSales = rawSales.filter((sale) => sale.status !== 'ANULLED' &&
                (sale.cashShiftId === sh.id ||
                    (!sale.cashShiftId &&
                        (sale.responsibleUserId || sale.userId) === sh.userId &&
                        new Date(sale.createdAt) >= new Date(sh.startedAt) &&
                        (!sh.endedAt || new Date(sale.createdAt) <= new Date(sh.endedAt)))));
            const shiftMovements = rawMovements.filter((mov) => mov.cashShiftId === sh.id ||
                (!mov.cashShiftId &&
                    mov.createdByUserId === sh.userId &&
                    new Date(mov.createdAt) >= new Date(sh.startedAt) &&
                    (!sh.endedAt || new Date(mov.createdAt) <= new Date(sh.endedAt))));
            const salesTotal = Math.round(shiftSales.reduce((acc, s) => acc + Number(s.total || 0), 0) * 100) / 100;
            const cashInTotal = Math.round(shiftMovements
                .filter((m) => m.type === client_1.CashMovementType.CASH_IN)
                .reduce((acc, m) => acc + Math.abs(Number(m.amount || 0)), 0) * 100) / 100;
            const cashOutTotal = Math.round(shiftMovements
                .filter((m) => m.type === client_1.CashMovementType.CASH_OUT)
                .reduce((acc, m) => acc + Math.abs(Number(m.amount || 0)), 0) * 100) / 100;
            return {
                ...sanitizedSh,
                salesCount: shiftSales.length,
                salesTotal,
                cashInTotal,
                cashOutTotal,
            };
        });
        const completedTransfers = rawTransfers
            .filter((t) => t.status === client_1.CashTransferStatus.COMPLETED)
            .map((t) => this.sanitizeTransfer(t));
        const intermediateDifferencesTotal = Math.round(completedTransfers.reduce((acc, t) => acc + Number(t.differenceAmount || 0), 0) * 100) / 100;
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
    async getSessionsHistory(query, businessId = 'default') {
        const where = { businessId };
        if (query.storeId)
            where.storeId = query.storeId;
        if (query.cashRegisterId)
            where.cashRegisterId = query.cashRegisterId;
        if (query.userId)
            where.openedByUserId = query.userId;
        if (query.status)
            where.status = query.status;
        if (query.startDate || query.endDate) {
            where.openedAt = {};
            if (query.startDate)
                where.openedAt.gte = new Date(query.startDate);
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
                },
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
    async getMovements(query, businessId = 'default') {
        const where = { businessId };
        if (query.cashSessionId)
            where.cashSessionId = query.cashSessionId;
        if (query.storeId)
            where.storeId = query.storeId;
        if (query.type)
            where.type = query.type;
        if (query.paymentMethod)
            where.paymentMethod = query.paymentMethod;
        if (query.startDate || query.endDate) {
            where.createdAt = {};
            if (query.startDate)
                where.createdAt.gte = new Date(query.startDate);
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
    async getReceiptConfig(storeId, businessId = 'default') {
        const settingKey = storeId ? `receipt_config_${storeId}` : 'receipt_config';
        let val = await this.settingsService.getSetting(settingKey);
        if (!val && storeId) {
            val = await this.settingsService.getSetting('receipt_config');
        }
        if (!val) {
            return exports.DEFAULT_RECEIPT_CONFIG;
        }
        try {
            return { ...exports.DEFAULT_RECEIPT_CONFIG, ...JSON.parse(val) };
        }
        catch {
            return exports.DEFAULT_RECEIPT_CONFIG;
        }
    }
    async updateReceiptConfig(dto, user, storeId, businessId = 'default') {
        const settingKey = storeId ? `receipt_config_${storeId}` : 'receipt_config';
        const current = await this.getReceiptConfig(storeId, businessId);
        const merged = { ...current, ...dto };
        await this.settingsService.setSetting(settingKey, JSON.stringify(merged), user, 'Configuración de Boleta de Venta Simple');
        await this.auditService.logAudit(user.id, user.name || 'Usuario', user.role || 'Administrador', 'RECEIPT_CONFIG_UPDATED', `Configuración de boleta actualizada${storeId ? ` para tienda ${storeId}` : ' globalmente'}`, settingKey);
        return merged;
    }
    async generateNextReceiptNumber(tx, series = 'B001', businessId = 'default') {
        const result = await tx.$queryRaw `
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
    async getReceiptBySaleId(saleId) {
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
            throw new common_1.NotFoundException('Comprobante no encontrado para esta venta');
        }
        return receipt;
    }
    async reprintReceipt(saleId, user) {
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
            throw new common_1.NotFoundException('Comprobante no encontrado para esta venta');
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
        await this.auditService.logAudit(user.id, user.name || 'Usuario', user.role || 'Cajero', 'RECEIPT_REPRINTED', `Boleta ${updated.number} reimpresa por ${user.name || 'Usuario'} (Copia #${updated.reprintedCount})`, updated.id);
        return updated;
    }
    getTransferIncludes() {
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
    async getAvailableCashiers(storeId, businessId = 'default') {
        if (!this.prisma.user)
            return [];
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
    async createCashTransfer(dto, user, businessId = 'default') {
        if (!user || !user.id) {
            throw new common_1.UnauthorizedException('Debe iniciar sesión para solicitar una transferencia de caja.');
        }
        let session = null;
        if (dto.cashSessionId) {
            session = await this.prisma.cashSession.findUnique({
                where: { id: dto.cashSessionId },
                include: {
                    cashRegister: true,
                    store: true,
                    openedByUser: { select: { id: true, name: true, email: true } },
                    currentResponsibleUser: { select: { id: true, name: true, email: true } },
                },
            });
        }
        else if (dto.cashRegisterId) {
            session = await this.prisma.cashSession.findFirst({
                where: {
                    cashRegisterId: dto.cashRegisterId,
                    status: client_1.CashSessionStatus.OPEN,
                },
                include: {
                    cashRegister: true,
                    store: true,
                    openedByUser: { select: { id: true, name: true, email: true } },
                    currentResponsibleUser: { select: { id: true, name: true, email: true } },
                },
            });
        }
        if (!session || (session.businessId && session.businessId !== businessId)) {
            throw new common_1.NotFoundException('No se encontró una sesión de caja válida para transferir.');
        }
        if (session.status !== client_1.CashSessionStatus.OPEN) {
            throw new common_1.BadRequestException('No se permite transferir una caja cerrada. La sesión de caja debe estar abierta (RN19).');
        }
        const fromUserId = session.currentResponsibleUserId || session.openedByUserId;
        if (!fromUserId) {
            throw new common_1.BadRequestException('La sesión de caja no tiene un cajero responsable asignado.');
        }
        const toUserId = dto.toUserId?.trim() || user.id;
        if (fromUserId === toUserId) {
            throw new common_1.BadRequestException('No se permite transferir la caja al mismo usuario que ya tiene el turno activo (RN20).');
        }
        if (this.prisma.user) {
            const targetUser = await this.prisma.user.findUnique({
                where: { id: toUserId },
            });
            if (!targetUser) {
                throw new common_1.NotFoundException('El usuario receptor especificado no existe.');
            }
            if (targetUser.active === false ||
                (targetUser.status && targetUser.status !== 'Activo')) {
                throw new common_1.BadRequestException('El usuario receptor se encuentra inactivo y no puede recibir la caja.');
            }
        }
        if (this.prisma.cashSession?.findMany) {
            const openStoreSessions = await this.prisma.cashSession.findMany({
                where: {
                    storeId: session.storeId,
                    status: client_1.CashSessionStatus.OPEN,
                },
            });
            const otherOpenForReceiver = (openStoreSessions || []).find((s) => s.id !== session.id &&
                s.status === client_1.CashSessionStatus.OPEN &&
                (s.currentResponsibleUserId || s.openedByUserId) === toUserId);
            if (otherOpenForReceiver) {
                throw new common_1.ConflictException('El cajero receptor ya tiene otra caja abierta bajo su responsabilidad en esta tienda.');
            }
        }
        const existingActiveTransfer = await this.prisma.cashTransfer.findFirst({
            where: {
                cashSessionId: session.id,
                status: { in: [client_1.CashTransferStatus.PENDING, client_1.CashTransferStatus.APPROVED] },
            },
            include: this.getTransferIncludes(),
        });
        if (existingActiveTransfer) {
            if (existingActiveTransfer.status === client_1.CashTransferStatus.PENDING &&
                (existingActiveTransfer.requestedByUserId === user.id ||
                    existingActiveTransfer.toUserId === toUserId)) {
                throw new common_1.ConflictException('Ya existe una solicitud de transferencia pendiente.');
            }
            throw new common_1.ConflictException('Ya existe una solicitud de transferencia activa sobre esta sesión de caja. Debe completarse, rechazarse o cancelarse antes de crear otra (RN18).');
        }
        const reason = (dto.reason || '').trim();
        if (!reason) {
            throw new common_1.BadRequestException('Debe seleccionar o indicar el motivo de la transferencia.');
        }
        const observations = dto.observations?.trim() || null;
        const isOtherReason = reason.toLowerCase() === 'otro';
        const isExceptional = dto.modality === client_1.CashTransferModality.EXCEPTIONAL;
        if ((isExceptional || isOtherReason) && !observations) {
            throw new common_1.BadRequestException('Las observaciones son obligatorias para transferencias excepcionales y para el motivo "Otro".');
        }
        const summary = await this.calculateSessionSummary(session.id);
        const expectedCashAmount = summary.expectedCashAmount;
        let deliveryConfirmedAt = null;
        let deliveryConfirmedById = null;
        if (dto.modality === client_1.CashTransferModality.NORMAL &&
            user.id === fromUserId &&
            dto.confirmDeliveryNow !== false) {
            deliveryConfirmedAt = new Date();
            deliveryConfirmedById = fromUserId;
        }
        let activeShiftId = session.activeShiftId || null;
        if (!activeShiftId && this.prisma.cashShift) {
            const currentShift = await this.prisma.cashShift.findFirst({
                where: {
                    cashSessionId: session.id,
                    status: client_1.CashShiftStatus.ACTIVE,
                },
            });
            if (currentShift) {
                activeShiftId = currentShift.id;
            }
        }
        const totalCount = await this.prisma.cashTransfer.count();
        const transferNumber = `TRF-${String(totalCount + 1).padStart(6, '0')}`;
        const created = await this.prisma.cashTransfer.create({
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
                status: client_1.CashTransferStatus.PENDING,
                expectedCashAmount: new client_1.Prisma.Decimal(expectedCashAmount),
                deliveryConfirmedAt,
                deliveryConfirmedByUserId: deliveryConfirmedById,
            },
            include: this.getTransferIncludes(),
        });
        await this.auditService.logAudit(user.id, user.name || 'Usuario', user.role || 'Cajero', 'CASH_TRANSFER_REQUESTED', `Solicitud de transferencia ${transferNumber} (${dto.modality}) creada en caja ${session.cashRegister?.name || session.cashRegisterId}. De: ${created.fromUser?.name || fromUserId} -> Para: ${created.toUser?.name || toUserId}. Motivo: ${reason}`, created.id);
        return {
            ...this.sanitizeTransfer(created),
            message: 'Tu solicitud de transferencia de caja ha sido registrada correctamente.',
        };
    }
    async getCashTransfers(query, user, businessId = 'default') {
        const where = { businessId };
        if (query.storeId)
            where.storeId = query.storeId;
        if (query.cashRegisterId)
            where.cashRegisterId = query.cashRegisterId;
        if (query.cashSessionId)
            where.cashSessionId = query.cashSessionId;
        if (query.status)
            where.status = query.status;
        if (query.modality)
            where.modality = query.modality;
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
            if (query.startDate)
                where.requestedAt.gte = new Date(query.startDate);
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
            this.prisma.cashTransfer.count({ where }),
            this.prisma.cashTransfer.findMany({
                where,
                include: this.getTransferIncludes(),
                orderBy: { requestedAt: 'desc' },
                skip,
                take: limit,
            }),
        ]);
        return {
            items: (items || []).map((t) => this.sanitizeTransfer(t)),
            pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit) || 1,
            },
        };
    }
    async getCashTransfersHistory(query, user, businessId = 'default') {
        return this.getCashTransfers(query, user, businessId);
    }
    async getCashTransferById(id, user, businessId = 'default') {
        const transfer = await this.prisma.cashTransfer.findUnique({
            where: { id },
            include: this.getTransferIncludes(),
        });
        if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
            throw new common_1.NotFoundException('Solicitud de transferencia de caja no encontrada.');
        }
        let liveExpectedCash = transfer.expectedCashAmount !== null && transfer.expectedCashAmount !== undefined
            ? Number(transfer.expectedCashAmount)
            : 0;
        if (transfer.status === client_1.CashTransferStatus.PENDING ||
            transfer.status === client_1.CashTransferStatus.APPROVED) {
            try {
                const summary = await this.calculateSessionSummary(transfer.cashSessionId);
                liveExpectedCash = summary.expectedCashAmount;
            }
            catch {
            }
        }
        return {
            ...this.sanitizeTransfer(transfer),
            liveExpectedCashAmount: liveExpectedCash,
        };
    }
    async confirmDelivery(id, dto, user, businessId = 'default') {
        if (!user || !user.id) {
            throw new common_1.UnauthorizedException('Debe iniciar sesión para confirmar la entrega de caja.');
        }
        const transfer = await this.prisma.cashTransfer.findUnique({
            where: { id },
            include: this.getTransferIncludes(),
        });
        if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
            throw new common_1.NotFoundException('Solicitud de transferencia de caja no encontrada.');
        }
        if (transfer.status === client_1.CashTransferStatus.COMPLETED) {
            throw new common_1.ConflictException('Esta transferencia ya fue completada anteriormente (RN30).');
        }
        if (transfer.status === client_1.CashTransferStatus.REJECTED ||
            transfer.status === client_1.CashTransferStatus.CANCELLED) {
            throw new common_1.BadRequestException(`No se puede confirmar la entrega de una transferencia en estado ${transfer.status}.`);
        }
        if (user.id !== transfer.fromUserId) {
            if (dto?.cashierPassword && this.prisma.user) {
                const outgoingUser = await this.prisma.user.findUnique({
                    where: { id: transfer.fromUserId },
                });
                const storedHash = outgoingUser?.passwordHash || outgoingUser?.password;
                const isValid = outgoingUser &&
                    storedHash &&
                    (await bcrypt.compare(dto.cashierPassword, storedHash));
                if (!isValid) {
                    throw new common_1.ForbiddenException('La contraseña del cajero saliente es incorrecta. No se pudo autenticar la entrega (RN10).');
                }
            }
            else {
                throw new common_1.ForbiddenException('Solo el cajero responsable actual puede confirmar la entrega de la caja (RN10).');
            }
        }
        if (transfer.deliveryConfirmedAt) {
            throw new common_1.ConflictException('La entrega de esta caja ya fue confirmada previamente por el cajero saliente.');
        }
        const summary = await this.calculateSessionSummary(transfer.cashSessionId);
        const updated = await this.prisma.cashTransfer.update({
            where: { id },
            data: {
                deliveryConfirmedAt: new Date(),
                deliveryConfirmedByUserId: transfer.fromUserId,
                expectedCashAmount: new client_1.Prisma.Decimal(summary.expectedCashAmount),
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
        await this.auditService.logAudit(transfer.fromUserId, transfer.fromUser?.name || user.name || 'Cajero', user.role || 'Cajero', 'CASH_TRANSFER_DELIVERY_CONFIRMED', `Cajero saliente ${transfer.fromUser?.name || transfer.fromUserId} confirmó la entrega de la caja en solicitud ${transfer.requestNumber}. Saldo esperado: S/ ${summary.expectedCashAmount.toFixed(2)}`, updated.id);
        return this.sanitizeTransfer(updated);
    }
    async approveCashTransfer(id, dto, user, businessId = 'default') {
        if (!user || !user.id) {
            throw new common_1.UnauthorizedException('No autenticado.');
        }
        const userPermissions = user.permissions || [];
        const hasApprovalPermission = user.role === 'Administrador' ||
            userPermissions.includes('cash.approve_transfers') ||
            userPermissions.includes('CAJA_APROBAR_TRANSFERENCIAS');
        if (!hasApprovalPermission) {
            throw new common_1.ForbiddenException('Solo un usuario con rol Administrador o con permiso CAJA_APROBAR_TRANSFERENCIAS puede autorizar transferencias de caja (RN06, RN09, RN24).');
        }
        return await this.prisma.$transaction(async (tx) => {
            const transfer = await tx.cashTransfer.findUnique({
                where: { id },
                include: this.getTransferIncludes(),
            });
            if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
                throw new common_1.NotFoundException('Solicitud de transferencia no encontrada.');
            }
            if (transfer.status !== client_1.CashTransferStatus.PENDING) {
                throw new common_1.ConflictException('Esta solicitud ya fue procesada.');
            }
            const session = await tx.cashSession.findUnique({
                where: { id: transfer.cashSessionId },
                include: { cashRegister: true, store: true },
            });
            if (!session || session.status !== client_1.CashSessionStatus.OPEN) {
                throw new common_1.BadRequestException('La caja ya no se encuentra abierta.');
            }
            if (session.cashRegisterId !== transfer.cashRegisterId) {
                throw new common_1.BadRequestException('La caja asociada a la sesión ha cambiado.');
            }
            const otherApproved = await tx.cashTransfer.findFirst({
                where: {
                    cashSessionId: session.id,
                    id: { not: transfer.id },
                    status: { in: [client_1.CashTransferStatus.APPROVED, client_1.CashTransferStatus.COMPLETED] },
                },
            });
            if (otherApproved) {
                throw new common_1.ConflictException('Ya existe otra transferencia aprobada para esta sesión de caja.');
            }
            const summary = await this.calculateSessionSummary(transfer.cashSessionId);
            const expectedCash = summary.expectedCashAmount;
            let withoutArqueo = false;
            let noArqueoReason = null;
            let pendingIncident = false;
            let countedCash = null;
            let difference = null;
            let arqueoObservations = dto.arqueoObservations?.trim() ||
                dto.observations?.trim() ||
                dto.authorizationNotes?.trim() ||
                transfer.differenceNotes ||
                null;
            if (dto.skipArqueo) {
                if (transfer.modality !== client_1.CashTransferModality.EXCEPTIONAL) {
                    throw new common_1.BadRequestException('La recepción sin arqueo únicamente está permitida en transferencias excepcionales (RN17).');
                }
                if (!dto.noArqueoReason || !dto.noArqueoReason.trim()) {
                    throw new common_1.BadRequestException('Debe registrar el motivo obligatorio para autorizar una recepción sin arqueo (RN17).');
                }
                withoutArqueo = true;
                noArqueoReason = dto.noArqueoReason.trim();
                pendingIncident = true;
            }
            else if (dto.countedCashAmount !== undefined && dto.countedCashAmount !== null) {
                countedCash = Math.round(Number(dto.countedCashAmount) * 100) / 100;
                difference = Math.round((countedCash - expectedCash) * 100) / 100;
                if (difference !== 0 && !arqueoObservations) {
                    throw new common_1.BadRequestException('Existe una diferencia de efectivo en el arqueo. Es obligatorio registrar una observación (RN16).');
                }
            }
            else if (dto.countedAmount !== undefined && dto.countedAmount !== null) {
                countedCash = Math.round(Number(dto.countedAmount) * 100) / 100;
                difference = Math.round((countedCash - expectedCash) * 100) / 100;
                if (difference !== 0 && !arqueoObservations) {
                    throw new common_1.BadRequestException('Existe una diferencia de efectivo en el arqueo. Es obligatorio registrar una observación (RN16).');
                }
            }
            else if (transfer.countedCashAmount !== null &&
                transfer.countedCashAmount !== undefined) {
                countedCash = Math.round(Number(transfer.countedCashAmount) * 100) / 100;
                difference = Math.round((countedCash - expectedCash) * 100) / 100;
                if (difference !== 0 && !arqueoObservations) {
                    throw new common_1.BadRequestException('Existe una diferencia de efectivo en el arqueo. Es obligatorio registrar una observación (RN16).');
                }
            }
            const now = new Date();
            let closedFromShiftId = transfer.fromShiftId || null;
            let newShiftId = null;
            if (tx.cashShift) {
                const activeShift = await tx.cashShift.findFirst({
                    where: {
                        cashSessionId: session.id,
                        status: client_1.CashShiftStatus.ACTIVE,
                    },
                });
                if (activeShift) {
                    closedFromShiftId = activeShift.id;
                    const shiftUpdateData = {
                        status: client_1.CashShiftStatus.TRANSFERRED,
                        endedAt: now,
                        expectedBalance: new client_1.Prisma.Decimal(expectedCash),
                        countedBalance: countedCash !== null ? new client_1.Prisma.Decimal(countedCash) : null,
                        deliveredBalance: countedCash !== null ? new client_1.Prisma.Decimal(countedCash) : null,
                        differenceAmount: difference !== null ? new client_1.Prisma.Decimal(difference) : null,
                        notes: arqueoObservations ||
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
                const shiftCreateData = {
                    businessId,
                    cashSessionId: session.id,
                    cashRegisterId: session.cashRegisterId,
                    storeId: session.storeId,
                    userId: transfer.toUserId,
                    shiftNumber: existingShiftsCount + 1,
                    startedAt: now,
                    receivedBalance: new client_1.Prisma.Decimal(countedCash !== null ? countedCash : expectedCash),
                    status: client_1.CashShiftStatus.ACTIVE,
                    notes: `Inicio de turno por transferencia #${transfer.transferNumber || transfer.requestNumber || transfer.id} (${transfer.modality})${withoutArqueo ? ' - Sin arqueo pendiente' : ''}`,
                };
                const newShift = await tx.cashShift.create({
                    data: shiftCreateData,
                });
                newShiftId = newShift.id;
            }
            await tx.cashSession.update({
                where: { id: session.id },
                data: {
                    currentResponsibleUserId: transfer.toUserId,
                    ...(newShiftId ? { activeShiftId: newShiftId } : {}),
                    status: client_1.CashSessionStatus.OPEN,
                },
            });
            const updated = await tx.cashTransfer.update({
                where: { id },
                data: {
                    status: client_1.CashTransferStatus.APPROVED,
                    authorizedByUserId: user.id,
                    authorizedAt: now,
                    expectedCashAmount: new client_1.Prisma.Decimal(expectedCash),
                    countedCashAmount: countedCash !== null ? new client_1.Prisma.Decimal(countedCash) : null,
                    differenceAmount: difference !== null ? new client_1.Prisma.Decimal(difference) : null,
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
            await this.auditService.logAudit(user.id, user.name || 'Administrador', user.role || 'Administrador', 'CASH_TRANSFER_APPROVED', `Transferencia ${transfer.transferNumber || transfer.requestNumber} (${transfer.modality}) AUTORIZADA por ${user.name || user.id}. cashSessionId: ${session.id}, cashRegisterId: ${session.cashRegisterId}, fromUserId: ${transfer.fromUserId}, toUserId: ${transfer.toUserId}, approvedBy: ${user.id}, fecha: ${now.toISOString()}. ${arqueoAuditDetail}`, updated.id);
            return {
                ...this.sanitizeTransfer(updated),
                approvedBy: { id: user.id, name: user.name, email: user.email },
                approvedAt: now,
                message: 'Solicitud de transferencia aprobada exitosamente. Responsabilidad operativa transferida.',
                differenceStatus: withoutArqueo
                    ? 'SIN_ARQUEO'
                    : difference === 0
                        ? 'SIN_DIFERENCIAS'
                        : (difference || 0) > 0
                            ? 'SOBRANTE'
                            : 'FALTANTE',
            };
        });
    }
    async rejectCashTransfer(id, dto, user, businessId = 'default') {
        if (!user || !user.id) {
            throw new common_1.UnauthorizedException('No autenticado.');
        }
        const userPermissions = user.permissions || [];
        const hasApprovalPermission = user.role === 'Administrador' ||
            userPermissions.includes('cash.approve_transfers') ||
            userPermissions.includes('CAJA_APROBAR_TRANSFERENCIAS');
        if (!hasApprovalPermission) {
            throw new common_1.ForbiddenException('Solo un usuario con rol Administrador o con permiso CAJA_APROBAR_TRANSFERENCIAS puede rechazar solicitudes de transferencia (RN24).');
        }
        return await this.prisma.$transaction(async (tx) => {
            const transfer = await tx.cashTransfer.findUnique({
                where: { id },
                include: this.getTransferIncludes(),
            });
            if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
                throw new common_1.NotFoundException('Solicitud de transferencia no encontrada.');
            }
            if (transfer.status !== client_1.CashTransferStatus.PENDING) {
                throw new common_1.ConflictException('Esta solicitud ya fue procesada.');
            }
            const rejectionReason = dto.rejectionReason?.trim() || dto.reason?.trim() || null;
            const now = new Date();
            const updated = await tx.cashTransfer.update({
                where: { id },
                data: {
                    status: client_1.CashTransferStatus.REJECTED,
                    authorizedByUserId: user.id,
                    authorizedAt: now,
                    rejectionReason,
                },
                include: this.getTransferIncludes(),
            });
            await this.auditService.logAudit(user.id, user.name || 'Administrador', user.role || 'Administrador', 'CASH_TRANSFER_REJECTED', `Transferencia ${transfer.transferNumber || transfer.requestNumber} RECHAZADA por ${user.name || user.id}. cashSessionId: ${transfer.cashSessionId}, cashRegisterId: ${transfer.cashRegisterId}, fromUserId: ${transfer.fromUserId}, toUserId: ${transfer.toUserId}, rejectedBy: ${user.id}, motivo: ${rejectionReason || 'Sin motivo'}, fecha: ${now.toISOString()}. El cajero responsable sigue siendo ${transfer.fromUser?.name || transfer.fromUserId}.`, updated.id);
            return {
                ...this.sanitizeTransfer(updated),
                rejectedBy: { id: user.id, name: user.name, email: user.email },
                rejectedAt: now,
                message: 'Solicitud de transferencia rechazada.',
            };
        });
    }
    async cancelCashTransfer(id, dto, user, businessId = 'default') {
        if (!user || !user.id) {
            throw new common_1.UnauthorizedException('No autenticado.');
        }
        const transfer = await this.prisma.cashTransfer.findUnique({
            where: { id },
            include: this.getTransferIncludes(),
        });
        if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
            throw new common_1.NotFoundException('Solicitud de transferencia no encontrada.');
        }
        if (transfer.status === client_1.CashTransferStatus.COMPLETED) {
            throw new common_1.BadRequestException('Las transferencias completadas se conservan en el historial y no pueden ser canceladas ni eliminadas (RN23).');
        }
        if (transfer.status === client_1.CashTransferStatus.REJECTED ||
            transfer.status === client_1.CashTransferStatus.CANCELLED) {
            throw new common_1.BadRequestException(`La transferencia ya se encuentra en estado ${transfer.status}.`);
        }
        const isParticipant = user.id === transfer.requestedByUserId ||
            user.id === transfer.fromUserId ||
            user.id === transfer.toUserId ||
            user.role === 'Administrador';
        if (!isParticipant) {
            throw new common_1.ForbiddenException('No tienes permisos para cancelar esta solicitud de transferencia.');
        }
        const updated = await this.prisma.cashTransfer.update({
            where: { id },
            data: {
                status: client_1.CashTransferStatus.CANCELLED,
                cancelledAt: new Date(),
                rejectionReason: dto?.cancellationReason?.trim() || `Cancelada por ${user.name || user.id}`,
            },
            include: this.getTransferIncludes(),
        });
        await this.auditService.logAudit(user.id, user.name || 'Usuario', user.role || 'Cajero', 'CASH_TRANSFER_CANCELLED', `Transferencia ${transfer.requestNumber} CANCELADA por ${user.name || user.id}. El responsable de la caja no fue modificado.`, updated.id);
        return this.sanitizeTransfer(updated);
    }
    async confirmReception(id, dto, user, businessId = 'default') {
        if (!user || !user.id) {
            throw new common_1.UnauthorizedException('Debe iniciar sesión para confirmar la recepción de caja.');
        }
        const transfer = await this.prisma.cashTransfer.findUnique({
            where: { id },
            include: this.getTransferIncludes(),
        });
        if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
            throw new common_1.NotFoundException('Solicitud de transferencia de caja no encontrada.');
        }
        if (transfer.status === client_1.CashTransferStatus.COMPLETED) {
            throw new common_1.ConflictException('Esta transferencia de caja ya fue completada anteriormente (RN30).');
        }
        if (transfer.status === client_1.CashTransferStatus.REJECTED ||
            transfer.status === client_1.CashTransferStatus.CANCELLED) {
            throw new common_1.BadRequestException(`No se puede confirmar la recepción de una transferencia en estado ${transfer.status}.`);
        }
        if (user.id !== transfer.toUserId) {
            throw new common_1.ForbiddenException('Solo el cajero receptor designado en la solicitud puede confirmar la recepción de la caja.');
        }
        if (transfer.modality === client_1.CashTransferModality.EXCEPTIONAL) {
            if (transfer.status !== client_1.CashTransferStatus.APPROVED || !transfer.authorizedByUserId) {
                throw new common_1.ForbiddenException('Las transferencias excepcionales requieren autorización administrativa antes de confirmar la recepción (RN09).');
            }
        }
        else {
            if (!transfer.deliveryConfirmedAt && transfer.status !== client_1.CashTransferStatus.APPROVED) {
                throw new common_1.BadRequestException('En una transferencia normal, el cajero saliente debe confirmar primero la entrega de la caja (RN10).');
            }
        }
        const liveSummary = await this.calculateSessionSummary(transfer.cashSessionId);
        const liveExpectedCash = liveSummary.expectedCashAmount;
        let expectedCashVal = transfer.status === client_1.CashTransferStatus.APPROVED &&
            transfer.expectedCashAmount !== null &&
            transfer.expectedCashAmount !== undefined
            ? Number(transfer.expectedCashAmount)
            : liveExpectedCash;
        let countedCashVal = null;
        let differenceVal = null;
        const arqueoObs = dto.arqueoObservations?.trim() ||
            dto.observations?.trim() ||
            transfer.arqueoObservations ||
            null;
        const isWithoutArqueo = Boolean(transfer.withoutArqueo) ||
            Boolean(transfer.noArqueoJustification) ||
            Boolean(transfer.noArqueoReason) ||
            transfer.arqueoPerformed === false;
        if (isWithoutArqueo) {
            countedCashVal = null;
            differenceVal = null;
        }
        else {
            if (dto.countedCashAmount !== undefined && dto.countedCashAmount !== null) {
                countedCashVal = Math.round(Number(dto.countedCashAmount) * 100) / 100;
            }
            else if (transfer.countedCashAmount !== null &&
                transfer.countedCashAmount !== undefined) {
                countedCashVal = Math.round(Number(transfer.countedCashAmount) * 100) / 100;
            }
            else {
                throw new common_1.BadRequestException('Debe ingresar el saldo contado en el arqueo de recepción (RN15).');
            }
            differenceVal = Math.round((countedCashVal - expectedCashVal) * 100) / 100;
            if (differenceVal !== 0) {
                if (!arqueoObs) {
                    throw new common_1.BadRequestException('Existe una diferencia de efectivo en el arqueo de recepción. Es obligatorio registrar una observación (RN16).');
                }
                if (transfer.status !== client_1.CashTransferStatus.APPROVED || !transfer.authorizedByUserId) {
                    await this.prisma.cashTransfer.update({
                        where: { id },
                        data: {
                            expectedCashAmount: new client_1.Prisma.Decimal(expectedCashVal),
                            countedCashAmount: new client_1.Prisma.Decimal(countedCashVal),
                            differenceAmount: new client_1.Prisma.Decimal(differenceVal),
                            cancellationReason: transfer.rejectionReason || transfer.cancellationReason || null,
                            arqueoObservations: arqueoObs,
                        },
                    });
                    throw new common_1.ForbiddenException(`Se detectó una diferencia de efectivo de S/ ${differenceVal.toFixed(2)} en el arqueo. Se ha registrado el arqueo y se requiere autorización administrativa antes de completar la recepción (RN16).`);
                }
            }
        }
        const result = await this.prisma.$transaction(async (tx) => {
            const currentTransfer = await tx.cashTransfer.findUnique({
                where: { id },
            });
            if (!currentTransfer || currentTransfer.status === client_1.CashTransferStatus.COMPLETED) {
                throw new common_1.ConflictException('Esta solicitud de transferencia ya fue completada anteriormente (RN30).');
            }
            const session = await tx.cashSession.findUnique({
                where: { id: transfer.cashSessionId },
                include: { cashRegister: true, store: true },
            });
            if (!session || session.status !== client_1.CashSessionStatus.OPEN) {
                throw new common_1.BadRequestException('No se puede completar la transferencia porque la sesión de caja no está abierta (RN19).');
            }
            const currentResponsibleId = session.currentResponsibleUserId || session.openedByUserId;
            if (currentResponsibleId !== transfer.fromUserId &&
                currentResponsibleId !== transfer.toUserId) {
                throw new common_1.ConflictException('El responsable actual de la caja cambió durante el proceso. No se puede completar esta transferencia.');
            }
            const now = new Date();
            let closedFromShiftId = transfer.fromShiftId || null;
            let newShiftId = null;
            if (tx.cashShift) {
                const activeShift = await tx.cashShift.findFirst({
                    where: {
                        cashSessionId: session.id,
                        status: client_1.CashShiftStatus.ACTIVE,
                    },
                });
                if (activeShift && activeShift.userId === transfer.fromUserId) {
                    closedFromShiftId = activeShift.id;
                    const shiftTransferredData = {
                        status: client_1.CashShiftStatus.TRANSFERRED,
                        endedAt: now,
                        expectedBalance: new client_1.Prisma.Decimal(expectedCashVal),
                        countedBalance: countedCashVal !== null ? new client_1.Prisma.Decimal(countedCashVal) : null,
                        deliveredBalance: countedCashVal !== null ? new client_1.Prisma.Decimal(countedCashVal) : null,
                        differenceAmount: differenceVal !== null ? new client_1.Prisma.Decimal(differenceVal) : null,
                        notes: arqueoObs || activeShift.notes,
                    };
                    await tx.cashShift.update({
                        where: { id: activeShift.id },
                        data: shiftTransferredData,
                    });
                }
                else if (activeShift && activeShift.userId === transfer.toUserId) {
                    newShiftId = activeShift.id;
                }
                if (!newShiftId) {
                    const existingShiftsCount = await tx.cashShift.count({
                        where: { cashSessionId: session.id },
                    });
                    const newShiftData = {
                        businessId,
                        cashSessionId: session.id,
                        cashRegisterId: session.cashRegisterId,
                        storeId: session.storeId,
                        userId: transfer.toUserId,
                        shiftNumber: existingShiftsCount + 1,
                        startedAt: now,
                        receivedBalance: new client_1.Prisma.Decimal(expectedCashVal),
                        status: client_1.CashShiftStatus.ACTIVE,
                        notes: `Inicio de turno por transferencia ${transfer.requestNumber} (${transfer.modality})`,
                    };
                    const newShift = await tx.cashShift.create({
                        data: newShiftData,
                    });
                    newShiftId = newShift.id;
                }
            }
            await tx.cashSession.update({
                where: { id: session.id },
                data: {
                    currentResponsibleUserId: transfer.toUserId,
                    ...(newShiftId ? { activeShiftId: newShiftId } : {}),
                    status: client_1.CashSessionStatus.OPEN,
                },
            });
            const completedTransfer = await tx.cashTransfer.update({
                where: { id },
                data: {
                    status: client_1.CashTransferStatus.COMPLETED,
                    fromShiftId: closedFromShiftId,
                    toShiftId: newShiftId,
                    expectedCashAmount: new client_1.Prisma.Decimal(expectedCashVal),
                    countedCashAmount: countedCashVal !== null ? new client_1.Prisma.Decimal(countedCashVal) : null,
                    differenceAmount: differenceVal !== null ? new client_1.Prisma.Decimal(differenceVal) : null,
                    differenceNotes: arqueoObs || transfer.differenceNotes,
                    arqueoPerformed: countedCashVal !== null || Boolean(transfer.countedCashAmount),
                    completedAt: now,
                },
                include: this.getTransferIncludes(),
            });
            return completedTransfer;
        });
        await this.auditService.logAudit(user.id, user.name || 'Cajero', user.role || 'Cajero', 'CASH_TRANSFER_COMPLETED', `Transferencia ${result.requestNumber} (${result.modality}) COMPLETADA. Nuevo responsable activo: ${result.toUser?.name || result.toUserId} (Anterior: ${result.fromUser?.name || result.fromUserId}). La sesión de caja permanece ABIERTA.`, result.id);
        const updatedSession = await this.getSessionById(transfer.cashSessionId, businessId);
        return {
            ...this.sanitizeTransfer(result),
            session: updatedSession,
            message: 'Transferencia completada correctamente. Ahora eres el responsable de la caja y puedes continuar registrando ventas.',
        };
    }
    async resolveTransferIncident(id, dto, user, businessId = 'default') {
        if (!user || user.role !== 'Administrador') {
            throw new common_1.ForbiddenException('Solo un Administrador puede resolver incidencias pendientes de arqueo.');
        }
        const transfer = await this.prisma.cashTransfer.findUnique({
            where: { id },
            include: this.getTransferIncludes(),
        });
        if (!transfer || (transfer.businessId && transfer.businessId !== businessId)) {
            throw new common_1.NotFoundException('Transferencia no encontrada.');
        }
        if (!transfer.pendingIncident) {
            throw new common_1.BadRequestException('Esta transferencia no tiene una incidencia pendiente de revisión.');
        }
        const resolutionNotes = dto.resolutionNotes?.trim();
        if (!resolutionNotes) {
            throw new common_1.BadRequestException('Debe ingresar las notas de resolución de la incidencia.');
        }
        let countedCashVal = transfer.countedCashAmount !== null && transfer.countedCashAmount !== undefined
            ? Number(transfer.countedCashAmount)
            : null;
        let differenceVal = transfer.differenceAmount !== null && transfer.differenceAmount !== undefined
            ? Number(transfer.differenceAmount)
            : null;
        if (dto.countedCashAmount !== undefined && dto.countedCashAmount !== null) {
            countedCashVal = Math.round(Number(dto.countedCashAmount) * 100) / 100;
            const expectedCashVal = Number(transfer.expectedCashAmount || 0);
            differenceVal = Math.round((countedCashVal - expectedCashVal) * 100) / 100;
        }
        const updated = await this.prisma.cashTransfer.update({
            where: { id },
            data: {
                pendingIncident: false,
                incidentResolved: true,
                incidentResolutionNotes: resolutionNotes,
                ...(countedCashVal !== null
                    ? {
                        countedCashAmount: new client_1.Prisma.Decimal(countedCashVal),
                        arqueoPerformed: true,
                    }
                    : {}),
                ...(differenceVal !== null
                    ? { differenceAmount: new client_1.Prisma.Decimal(differenceVal) }
                    : {}),
            },
            include: this.getTransferIncludes(),
        });
        await this.auditService.logAudit(user.id, user.name || 'Administrador', user.role || 'Administrador', 'CASH_TRANSFER_INCIDENT_RESOLVED', `Incidencia de arqueo resuelta en transferencia ${transfer.requestNumber}. Notas: ${resolutionNotes}`, updated.id);
        return this.sanitizeTransfer(updated);
    }
};
exports.CashService = CashService;
exports.CashService = CashService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_service_1.AuditService,
        settings_service_1.SettingsService])
], CashService);
//# sourceMappingURL=cash.service.js.map