import { CashRegisterStatus } from '@prisma/client';
import { CashService } from './cash.service';
import { CreateCashRegisterDto, UpdateCashRegisterDto, OpenCashSessionDto, CloseCashSessionDto, CreateCashMovementDto, ReceiptConfigDto, GetCashSessionsQueryDto, GetCashMovementsQueryDto, CreateCashTransferDto, ConfirmDeliveryCashTransferDto, ApproveCashTransferDto, RejectCashTransferDto, CancelCashTransferDto, ConfirmReceptionCashTransferDto, ResolveTransferIncidentDto, GetCashTransfersQueryDto } from './cash.dto';
export declare class CashController {
    private readonly cashService;
    constructor(cashService: CashService);
    createRegister(dto: CreateCashRegisterDto, req: any): Promise<{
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
    getRegisters(storeId?: string): Promise<any[]>;
    updateRegister(id: string, dto: UpdateCashRegisterDto, req: any): Promise<{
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
    updateRegisterStatus(id: string, status: CashRegisterStatus, req: any): Promise<{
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
    getCurrentSession(storeId: string, req: any): Promise<any>;
    openSession(dto: OpenCashSessionDto, req: any): Promise<any>;
    closeSession(id: string, dto: CloseCashSessionDto, req: any): Promise<any>;
    getSessionsHistory(query: GetCashSessionsQueryDto): Promise<{
        items: any[];
        pagination: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    getSessionById(id: string): Promise<any>;
    getSessionSummary(id: string): Promise<{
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
    addManualMovement(id: string, dto: CreateCashMovementDto, req: any): Promise<{
        movement: {
            id: string;
            businessId: string;
            createdAt: Date;
            storeId: string;
            type: import("@prisma/client").$Enums.CashMovementType;
            cashRegisterId: string;
            notes: string | null;
            saleId: string | null;
            amount: import("@prisma/client-runtime-utils").Decimal;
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
    getMovements(query: GetCashMovementsQueryDto): Promise<{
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
            amount: import("@prisma/client-runtime-utils").Decimal;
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
    getReceiptConfig(storeId?: string): Promise<any>;
    updateReceiptConfig(dto: ReceiptConfigDto, storeId: string, req: any): Promise<any>;
}
export declare class ReceiptSalesController {
    private readonly cashService;
    constructor(cashService: CashService);
    getSaleReceipt(saleId: string): Promise<{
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
                dailyDebtBalance: import("@prisma/client-runtime-utils").Decimal | null;
                bankDebtBalance: import("@prisma/client-runtime-utils").Decimal | null;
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
                unitPrice: import("@prisma/client-runtime-utils").Decimal;
                lineTotal: import("@prisma/client-runtime-utils").Decimal;
                productType: import("@prisma/client").$Enums.ProductSaleType;
            }[];
            payments: {
                id: string;
                createdAt: Date;
                saleId: string;
                method: import("@prisma/client").$Enums.SalePaymentMethod;
                amount: import("@prisma/client-runtime-utils").Decimal;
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
            subtotal: import("@prisma/client-runtime-utils").Decimal;
            total: import("@prisma/client-runtime-utils").Decimal;
            cardSurcharge: import("@prisma/client-runtime-utils").Decimal | null;
            paymentStatus: string;
            cashReceived: import("@prisma/client-runtime-utils").Decimal | null;
            cashChange: import("@prisma/client-runtime-utils").Decimal | null;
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
        configSnapshot: import("@prisma/client/runtime/client").JsonValue;
        reprintedCount: number;
        lastReprintedAt: Date | null;
    }>;
    reprintSaleReceipt(saleId: string, req: any): Promise<{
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
                dailyDebtBalance: import("@prisma/client-runtime-utils").Decimal | null;
                bankDebtBalance: import("@prisma/client-runtime-utils").Decimal | null;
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
                unitPrice: import("@prisma/client-runtime-utils").Decimal;
                lineTotal: import("@prisma/client-runtime-utils").Decimal;
                productType: import("@prisma/client").$Enums.ProductSaleType;
            }[];
            payments: {
                id: string;
                createdAt: Date;
                saleId: string;
                method: import("@prisma/client").$Enums.SalePaymentMethod;
                amount: import("@prisma/client-runtime-utils").Decimal;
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
            subtotal: import("@prisma/client-runtime-utils").Decimal;
            total: import("@prisma/client-runtime-utils").Decimal;
            cardSurcharge: import("@prisma/client-runtime-utils").Decimal | null;
            paymentStatus: string;
            cashReceived: import("@prisma/client-runtime-utils").Decimal | null;
            cashChange: import("@prisma/client-runtime-utils").Decimal | null;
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
        configSnapshot: import("@prisma/client/runtime/client").JsonValue;
        reprintedCount: number;
        lastReprintedAt: Date | null;
    }>;
}
export declare class StoreCashRegistersController {
    private readonly cashService;
    constructor(cashService: CashService);
    getRegisters(storeId: string): Promise<any[]>;
    createRegister(storeId: string, dto: CreateCashRegisterDto, req: any): Promise<{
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
}
export declare class CashRegistersDirectController {
    private readonly cashService;
    constructor(cashService: CashService);
    getRegisters(storeId?: string): Promise<any[]>;
    updateRegister(id: string, dto: UpdateCashRegisterDto, req: any): Promise<{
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
    updateRegisterStatus(id: string, status: CashRegisterStatus, req: any): Promise<{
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
}
export declare class CashTransfersController {
    private readonly cashService;
    constructor(cashService: CashService);
    getAvailableCashiers(storeId?: string): Promise<{
        id: string;
        name: string;
        active: boolean;
        email: string;
        role: import("@prisma/client").$Enums.UserRole;
    }[]>;
    createTransfer(dto: CreateCashTransferDto, req: any): Promise<any>;
    getTransfers(query: GetCashTransfersQueryDto, req: any): Promise<{
        items: any;
        pagination: {
            total: any;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    getTransfersHistory(query: GetCashTransfersQueryDto, req: any): Promise<{
        items: any;
        pagination: {
            total: any;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    getTransferById(id: string, req: any): Promise<any>;
    confirmDelivery(id: string, dto: ConfirmDeliveryCashTransferDto, req: any): Promise<any>;
    approveTransfer(id: string, dto: ApproveCashTransferDto, req: any): Promise<any>;
    rejectTransfer(id: string, dto: RejectCashTransferDto, req: any): Promise<any>;
    cancelTransfer(id: string, dto: CancelCashTransferDto, req: any): Promise<any>;
    confirmReception(id: string, dto: ConfirmReceptionCashTransferDto, req: any): Promise<any>;
    resolveIncident(id: string, dto: ResolveTransferIncidentDto, req: any): Promise<any>;
}
