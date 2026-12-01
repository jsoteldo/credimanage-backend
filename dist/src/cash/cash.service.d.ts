import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { CreateCashRegisterDto, UpdateCashRegisterDto, OpenCashSessionDto, CloseCashSessionDto, CreateCashMovementDto, ReceiptConfigDto, GetCashSessionsQueryDto, GetCashMovementsQueryDto, CreateCashTransferDto, ConfirmDeliveryCashTransferDto, ApproveCashTransferDto, RejectCashTransferDto, CancelCashTransferDto, ConfirmReceptionCashTransferDto, ResolveTransferIncidentDto, GetCashTransfersQueryDto } from './cash.dto';
import { Prisma } from '@prisma/client';
export declare const DEFAULT_RECEIPT_CONFIG: {
    businessName: string;
    secondaryText: string;
    address: string;
    phone: string;
    footerMessage: string;
    paperWidth: string;
    showLogo: boolean;
    showProductCode: boolean;
    showCustomer: boolean;
    showCashier: boolean;
    showStore: boolean;
    showPaymentMethods: boolean;
    series: string;
};
export declare class CashService {
    private prisma;
    private auditService;
    private settingsService;
    constructor(prisma: PrismaService, auditService: AuditService, settingsService: SettingsService);
    createCashRegister(dto: CreateCashRegisterDto, user: any, businessId?: string): Promise<{
        store: {
            id: string;
            code: string | null;
            name: string;
        };
    } & {
        id: string;
        businessId: string;
        code: string;
        name: string;
        status: import("@prisma/client").$Enums.CashRegisterStatus;
        createdAt: Date;
        updatedAt: Date;
        storeId: string;
    }>;
    getCashRegisters(storeId?: string, businessId?: string): Promise<any[]>;
    updateCashRegister(id: string, dto: UpdateCashRegisterDto, user: any, businessId?: string): Promise<{
        store: {
            id: string;
            code: string | null;
            name: string;
        };
    } & {
        id: string;
        businessId: string;
        code: string;
        name: string;
        status: import("@prisma/client").$Enums.CashRegisterStatus;
        createdAt: Date;
        updatedAt: Date;
        storeId: string;
    }>;
    getCurrentSession(user: any, storeId?: string, businessId?: string): Promise<any>;
    private sanitizeTransfer;
    private sanitizeShift;
    private sanitizeSession;
    openSession(dto: OpenCashSessionDto, user: any, businessId?: string): Promise<any>;
    calculateSessionSummary(sessionId: string, txClient?: Prisma.TransactionClient): Promise<{
        openingCash: number;
        cashSales: number;
        yapeSales: number;
        plinSales: number;
        cardSales: number;
        transferSales: number;
        creditSales: number;
        cashIn: number;
        cashOut: number;
        cashDebtPayments: number;
        cashLoanPayments: number;
        cashSaleReversals: number;
        closingAdjustments: number;
        expectedCashAmount: number;
        totalSalesAmount: number;
        salesCount: number;
        methodsSummary: {
            CASH: number;
            YAPE: number;
            PLIN: number;
            CARD: number;
            TRANSFER: number;
            CREDIT: number;
        };
    }>;
    checkMovementPermission(user: any, type: 'CASH_IN' | 'CASH_OUT'): Promise<void>;
    addManualMovement(sessionId: string, dto: CreateCashMovementDto, user: any, businessId?: string): Promise<{
        movement: {
            id: string;
            businessId: string;
            createdAt: Date;
            storeId: string;
            type: import("@prisma/client").$Enums.CashMovementType;
            cashRegisterId: string;
            notes: string | null;
            saleId: string | null;
            amount: Prisma.Decimal;
            cashSessionId: string;
            cashShiftId: string | null;
            paymentMethod: import("@prisma/client").$Enums.SalePaymentMethod;
            referenceType: string | null;
            referenceId: string | null;
            description: string | null;
            createdByUserId: string;
        };
        summary: {
            openingCash: number;
            cashSales: number;
            yapeSales: number;
            plinSales: number;
            cardSales: number;
            transferSales: number;
            creditSales: number;
            cashIn: number;
            cashOut: number;
            cashDebtPayments: number;
            cashLoanPayments: number;
            cashSaleReversals: number;
            closingAdjustments: number;
            expectedCashAmount: number;
            totalSalesAmount: number;
            salesCount: number;
            methodsSummary: {
                CASH: number;
                YAPE: number;
                PLIN: number;
                CARD: number;
                TRANSFER: number;
                CREDIT: number;
            };
        };
        warning: string | null;
    }>;
    closeSession(sessionId: string, dto: CloseCashSessionDto, user: any, businessId?: string): Promise<any>;
    getSessionById(sessionId: string, businessId?: string): Promise<any>;
    getSessionsHistory(query: GetCashSessionsQueryDto, businessId?: string): Promise<{
        items: any[];
        pagination: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    getMovements(query: GetCashMovementsQueryDto, businessId?: string): Promise<{
        items: ({
            store: {
                id: string;
                name: string;
            };
            cashRegister: {
                id: string;
                code: string;
                name: string;
            };
            createdByUser: {
                id: string;
                name: string;
            };
        } & {
            id: string;
            businessId: string;
            createdAt: Date;
            storeId: string;
            type: import("@prisma/client").$Enums.CashMovementType;
            cashRegisterId: string;
            notes: string | null;
            saleId: string | null;
            amount: Prisma.Decimal;
            cashSessionId: string;
            cashShiftId: string | null;
            paymentMethod: import("@prisma/client").$Enums.SalePaymentMethod;
            referenceType: string | null;
            referenceId: string | null;
            description: string | null;
            createdByUserId: string;
        })[];
        pagination: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    getReceiptConfig(storeId?: string, businessId?: string): Promise<any>;
    updateReceiptConfig(dto: ReceiptConfigDto, user: any, storeId?: string, businessId?: string): Promise<any>;
    generateNextReceiptNumber(tx: Prisma.TransactionClient, series?: string, businessId?: string): Promise<{
        number: string;
        sequence: number;
        series: string;
    }>;
    getReceiptBySaleId(saleId: string): Promise<{
        sale: {
            store: {
                id: string;
                businessId: string;
                code: string | null;
                name: string;
                createdAt: Date;
                updatedAt: Date;
                address: string | null;
                type: import("@prisma/client").$Enums.LocationType;
                active: boolean;
            };
            client: {
                id: string;
                name: string;
                status: import("@prisma/client").$Enums.ClientStatus;
                createdAt: Date;
                updatedAt: Date;
                address: string;
                clientNumber: string;
                phone: string;
                creditLimit: number;
                currentBalance: number;
                dailyDebtBalance: Prisma.Decimal | null;
                bankDebtBalance: Prisma.Decimal | null;
                balanceModelVersion: string | null;
                balanceOrigin: string | null;
                paymentPeriod: import("@prisma/client").$Enums.PaymentPeriod;
                paymentDay: string;
                nextDueDate: string;
            } | null;
            items: {
                id: string;
                createdAt: Date;
                saleId: string;
                productId: string;
                productCodeSnapshot: string;
                productNameSnapshot: string;
                quantity: number;
                unitPrice: Prisma.Decimal;
                lineTotal: Prisma.Decimal;
                productType: import("@prisma/client").$Enums.ProductSaleType;
            }[];
            payments: {
                id: string;
                createdAt: Date;
                saleId: string;
                method: import("@prisma/client").$Enums.SalePaymentMethod;
                amount: Prisma.Decimal;
                reference: string | null;
            }[];
        } & {
            id: string;
            businessId: string;
            status: import("@prisma/client").$Enums.SaleStatus;
            createdAt: Date;
            storeId: string;
            notes: string | null;
            saleNumber: string;
            clientId: string | null;
            subtotal: Prisma.Decimal;
            total: Prisma.Decimal;
            cardSurcharge: Prisma.Decimal | null;
            paymentStatus: string;
            cashReceived: Prisma.Decimal | null;
            cashChange: Prisma.Decimal | null;
            createdBy: string;
            completedAt: Date | null;
            annulledAt: Date | null;
            annulledBy: string | null;
            annulReason: string | null;
            cashSessionId: string | null;
            cashShiftId: string | null;
            responsibleUserId: string | null;
        };
    } & {
        number: string;
        id: string;
        businessId: string;
        createdAt: Date;
        notes: string | null;
        saleId: string;
        series: string;
        sequence: number;
        configSnapshot: Prisma.JsonValue;
        reprintedCount: number;
        lastReprintedAt: Date | null;
    }>;
    reprintReceipt(saleId: string, user: any): Promise<{
        sale: {
            store: {
                id: string;
                businessId: string;
                code: string | null;
                name: string;
                createdAt: Date;
                updatedAt: Date;
                address: string | null;
                type: import("@prisma/client").$Enums.LocationType;
                active: boolean;
            };
            client: {
                id: string;
                name: string;
                status: import("@prisma/client").$Enums.ClientStatus;
                createdAt: Date;
                updatedAt: Date;
                address: string;
                clientNumber: string;
                phone: string;
                creditLimit: number;
                currentBalance: number;
                dailyDebtBalance: Prisma.Decimal | null;
                bankDebtBalance: Prisma.Decimal | null;
                balanceModelVersion: string | null;
                balanceOrigin: string | null;
                paymentPeriod: import("@prisma/client").$Enums.PaymentPeriod;
                paymentDay: string;
                nextDueDate: string;
            } | null;
            items: {
                id: string;
                createdAt: Date;
                saleId: string;
                productId: string;
                productCodeSnapshot: string;
                productNameSnapshot: string;
                quantity: number;
                unitPrice: Prisma.Decimal;
                lineTotal: Prisma.Decimal;
                productType: import("@prisma/client").$Enums.ProductSaleType;
            }[];
            payments: {
                id: string;
                createdAt: Date;
                saleId: string;
                method: import("@prisma/client").$Enums.SalePaymentMethod;
                amount: Prisma.Decimal;
                reference: string | null;
            }[];
        } & {
            id: string;
            businessId: string;
            status: import("@prisma/client").$Enums.SaleStatus;
            createdAt: Date;
            storeId: string;
            notes: string | null;
            saleNumber: string;
            clientId: string | null;
            subtotal: Prisma.Decimal;
            total: Prisma.Decimal;
            cardSurcharge: Prisma.Decimal | null;
            paymentStatus: string;
            cashReceived: Prisma.Decimal | null;
            cashChange: Prisma.Decimal | null;
            createdBy: string;
            completedAt: Date | null;
            annulledAt: Date | null;
            annulledBy: string | null;
            annulReason: string | null;
            cashSessionId: string | null;
            cashShiftId: string | null;
            responsibleUserId: string | null;
        };
    } & {
        number: string;
        id: string;
        businessId: string;
        createdAt: Date;
        notes: string | null;
        saleId: string;
        series: string;
        sequence: number;
        configSnapshot: Prisma.JsonValue;
        reprintedCount: number;
        lastReprintedAt: Date | null;
    }>;
    private getTransferIncludes;
    getAvailableCashiers(storeId?: string, businessId?: string): Promise<{
        id: string;
        name: string;
        active: boolean;
        email: string;
        role: import("@prisma/client").$Enums.UserRole;
    }[]>;
    createCashTransfer(dto: CreateCashTransferDto, user: any, businessId?: string): Promise<any>;
    getCashTransfers(query: GetCashTransfersQueryDto, user?: any, businessId?: string): Promise<{
        items: any;
        pagination: {
            total: any;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    getCashTransfersHistory(query: GetCashTransfersQueryDto, user?: any, businessId?: string): Promise<{
        items: any;
        pagination: {
            total: any;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    getCashTransferById(id: string, user?: any, businessId?: string): Promise<any>;
    confirmDelivery(id: string, dto: ConfirmDeliveryCashTransferDto, user: any, businessId?: string): Promise<any>;
    approveCashTransfer(id: string, dto: ApproveCashTransferDto, user: any, businessId?: string): Promise<any>;
    rejectCashTransfer(id: string, dto: RejectCashTransferDto, user: any, businessId?: string): Promise<any>;
    cancelCashTransfer(id: string, dto: CancelCashTransferDto, user: any, businessId?: string): Promise<any>;
    confirmReception(id: string, dto: ConfirmReceptionCashTransferDto, user: any, businessId?: string): Promise<any>;
    resolveTransferIncident(id: string, dto: ResolveTransferIncidentDto, user: any, businessId?: string): Promise<any>;
}
