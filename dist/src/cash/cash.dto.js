"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GetCashTransfersQueryDto = exports.ResolveTransferIncidentDto = exports.ConfirmReceptionCashTransferDto = exports.CancelCashTransferDto = exports.RejectCashTransferDto = exports.ApproveCashTransferDto = exports.ConfirmDeliveryCashTransferDto = exports.CreateCashTransferDto = exports.GetCashMovementsQueryDto = exports.GetCashSessionsQueryDto = exports.ReceiptConfigDto = exports.CreateCashMovementDto = exports.CloseCashSessionDto = exports.OpenCashSessionDto = exports.UpdateCashRegisterDto = exports.CreateCashRegisterDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const client_1 = require("@prisma/client");
class CreateCashRegisterDto {
    storeId;
    code;
    name;
    status;
}
exports.CreateCashRegisterDto = CreateCashRegisterDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateCashRegisterDto.prototype, "storeId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateCashRegisterDto.prototype, "code", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateCashRegisterDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(client_1.CashRegisterStatus),
    __metadata("design:type", String)
], CreateCashRegisterDto.prototype, "status", void 0);
class UpdateCashRegisterDto {
    code;
    name;
    status;
}
exports.UpdateCashRegisterDto = UpdateCashRegisterDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], UpdateCashRegisterDto.prototype, "code", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], UpdateCashRegisterDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(client_1.CashRegisterStatus),
    __metadata("design:type", String)
], UpdateCashRegisterDto.prototype, "status", void 0);
class OpenCashSessionDto {
    cashRegisterId;
    storeId;
    openingCashAmount;
    notes;
}
exports.OpenCashSessionDto = OpenCashSessionDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], OpenCashSessionDto.prototype, "cashRegisterId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], OpenCashSessionDto.prototype, "storeId", void 0);
__decorate([
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0, { message: 'El fondo inicial no puede ser negativo' }),
    __metadata("design:type", Number)
], OpenCashSessionDto.prototype, "openingCashAmount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], OpenCashSessionDto.prototype, "notes", void 0);
class CloseCashSessionDto {
    countedCashAmount;
    notes;
    lastMovementCount;
}
exports.CloseCashSessionDto = CloseCashSessionDto;
__decorate([
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0, { message: 'El monto contado no puede ser negativo' }),
    __metadata("design:type", Number)
], CloseCashSessionDto.prototype, "countedCashAmount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CloseCashSessionDto.prototype, "notes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CloseCashSessionDto.prototype, "lastMovementCount", void 0);
class CreateCashMovementDto {
    type;
    amount;
    reason;
    notes;
}
exports.CreateCashMovementDto = CreateCashMovementDto;
__decorate([
    (0, class_validator_1.IsIn)(['CASH_IN', 'CASH_OUT'], {
        message: 'El tipo de movimiento manual debe ser CASH_IN o CASH_OUT',
    }),
    __metadata("design:type", String)
], CreateCashMovementDto.prototype, "type", void 0);
__decorate([
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01, { message: 'El monto debe ser mayor a 0' }),
    __metadata("design:type", Number)
], CreateCashMovementDto.prototype, "amount", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: 'El motivo es obligatorio' }),
    __metadata("design:type", String)
], CreateCashMovementDto.prototype, "reason", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCashMovementDto.prototype, "notes", void 0);
class ReceiptConfigDto {
    businessName;
    secondaryText;
    address;
    phone;
    footerMessage;
    paperWidth;
    showLogo;
    showProductCode;
    showCustomer;
    showCashier;
    showStore;
    showPaymentMethods;
    series;
}
exports.ReceiptConfigDto = ReceiptConfigDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: 'El nombre comercial es obligatorio' }),
    __metadata("design:type", String)
], ReceiptConfigDto.prototype, "businessName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReceiptConfigDto.prototype, "secondaryText", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReceiptConfigDto.prototype, "address", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReceiptConfigDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReceiptConfigDto.prototype, "footerMessage", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['58mm', '80mm', 'a4']),
    __metadata("design:type", String)
], ReceiptConfigDto.prototype, "paperWidth", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ReceiptConfigDto.prototype, "showLogo", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ReceiptConfigDto.prototype, "showProductCode", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ReceiptConfigDto.prototype, "showCustomer", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ReceiptConfigDto.prototype, "showCashier", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ReceiptConfigDto.prototype, "showStore", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ReceiptConfigDto.prototype, "showPaymentMethods", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReceiptConfigDto.prototype, "series", void 0);
class GetCashSessionsQueryDto {
    storeId;
    cashRegisterId;
    userId;
    status;
    startDate;
    endDate;
    page;
    limit;
}
exports.GetCashSessionsQueryDto = GetCashSessionsQueryDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashSessionsQueryDto.prototype, "storeId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashSessionsQueryDto.prototype, "cashRegisterId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashSessionsQueryDto.prototype, "userId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(client_1.CashSessionStatus),
    __metadata("design:type", String)
], GetCashSessionsQueryDto.prototype, "status", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashSessionsQueryDto.prototype, "startDate", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashSessionsQueryDto.prototype, "endDate", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GetCashSessionsQueryDto.prototype, "page", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GetCashSessionsQueryDto.prototype, "limit", void 0);
class GetCashMovementsQueryDto {
    cashSessionId;
    storeId;
    type;
    paymentMethod;
    startDate;
    endDate;
    page;
    limit;
}
exports.GetCashMovementsQueryDto = GetCashMovementsQueryDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashMovementsQueryDto.prototype, "cashSessionId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashMovementsQueryDto.prototype, "storeId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(client_1.CashMovementType),
    __metadata("design:type", String)
], GetCashMovementsQueryDto.prototype, "type", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(client_1.SalePaymentMethod),
    __metadata("design:type", String)
], GetCashMovementsQueryDto.prototype, "paymentMethod", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashMovementsQueryDto.prototype, "startDate", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashMovementsQueryDto.prototype, "endDate", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GetCashMovementsQueryDto.prototype, "page", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GetCashMovementsQueryDto.prototype, "limit", void 0);
class CreateCashTransferDto {
    cashSessionId;
    cashRegisterId;
    storeId;
    toUserId;
    modality;
    reason;
    observations;
    confirmDelivery;
    confirmDeliveryNow;
}
exports.CreateCashTransferDto = CreateCashTransferDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCashTransferDto.prototype, "cashSessionId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCashTransferDto.prototype, "cashRegisterId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCashTransferDto.prototype, "storeId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCashTransferDto.prototype, "toUserId", void 0);
__decorate([
    (0, class_validator_1.IsIn)(['NORMAL', 'EXCEPTIONAL'], {
        message: 'La modalidad de transferencia debe ser NORMAL o EXCEPTIONAL',
    }),
    __metadata("design:type", String)
], CreateCashTransferDto.prototype, "modality", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: 'El motivo de la transferencia es obligatorio' }),
    __metadata("design:type", String)
], CreateCashTransferDto.prototype, "reason", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCashTransferDto.prototype, "observations", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateCashTransferDto.prototype, "confirmDelivery", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateCashTransferDto.prototype, "confirmDeliveryNow", void 0);
class ConfirmDeliveryCashTransferDto {
    observations;
    notes;
    cashierPassword;
}
exports.ConfirmDeliveryCashTransferDto = ConfirmDeliveryCashTransferDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ConfirmDeliveryCashTransferDto.prototype, "observations", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ConfirmDeliveryCashTransferDto.prototype, "notes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ConfirmDeliveryCashTransferDto.prototype, "cashierPassword", void 0);
class ApproveCashTransferDto {
    countedCashAmount;
    countedAmount;
    skipArqueo;
    withoutArqueo;
    noArqueoJustification;
    noArqueoReason;
    authorizationNotes;
    differenceNotes;
    arqueoObservations;
    observations;
}
exports.ApproveCashTransferDto = ApproveCashTransferDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0, { message: 'El saldo contado no puede ser negativo' }),
    __metadata("design:type", Number)
], ApproveCashTransferDto.prototype, "countedCashAmount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0, { message: 'El saldo contado no puede ser negativo' }),
    __metadata("design:type", Number)
], ApproveCashTransferDto.prototype, "countedAmount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ApproveCashTransferDto.prototype, "skipArqueo", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ApproveCashTransferDto.prototype, "withoutArqueo", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ApproveCashTransferDto.prototype, "noArqueoJustification", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ApproveCashTransferDto.prototype, "noArqueoReason", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ApproveCashTransferDto.prototype, "authorizationNotes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ApproveCashTransferDto.prototype, "differenceNotes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ApproveCashTransferDto.prototype, "arqueoObservations", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ApproveCashTransferDto.prototype, "observations", void 0);
class RejectCashTransferDto {
    reason;
    rejectionReason;
}
exports.RejectCashTransferDto = RejectCashTransferDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], RejectCashTransferDto.prototype, "reason", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], RejectCashTransferDto.prototype, "rejectionReason", void 0);
class CancelCashTransferDto {
    reason;
    cancellationReason;
}
exports.CancelCashTransferDto = CancelCashTransferDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CancelCashTransferDto.prototype, "reason", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CancelCashTransferDto.prototype, "cancellationReason", void 0);
class ConfirmReceptionCashTransferDto {
    countedCashAmount;
    countedAmount;
    acceptedConformity;
    differenceNotes;
    arqueoObservations;
    observations;
}
exports.ConfirmReceptionCashTransferDto = ConfirmReceptionCashTransferDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0, { message: 'El saldo contado no puede ser negativo' }),
    __metadata("design:type", Number)
], ConfirmReceptionCashTransferDto.prototype, "countedCashAmount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0, { message: 'El saldo contado no puede ser negativo' }),
    __metadata("design:type", Number)
], ConfirmReceptionCashTransferDto.prototype, "countedAmount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ConfirmReceptionCashTransferDto.prototype, "acceptedConformity", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ConfirmReceptionCashTransferDto.prototype, "differenceNotes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ConfirmReceptionCashTransferDto.prototype, "arqueoObservations", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ConfirmReceptionCashTransferDto.prototype, "observations", void 0);
class ResolveTransferIncidentDto {
    resolutionNotes;
    countedCashAmount;
}
exports.ResolveTransferIncidentDto = ResolveTransferIncidentDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: 'Debe registrar la nota de resolución de la incidencia' }),
    __metadata("design:type", String)
], ResolveTransferIncidentDto.prototype, "resolutionNotes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ResolveTransferIncidentDto.prototype, "countedCashAmount", void 0);
class GetCashTransfersQueryDto {
    storeId;
    cashRegisterId;
    cashSessionId;
    status;
    modality;
    userId;
    fromUserId;
    toUserId;
    startDate;
    endDate;
    pendingIncident;
    page;
    limit;
}
exports.GetCashTransfersQueryDto = GetCashTransfersQueryDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "storeId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "cashRegisterId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "cashSessionId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "status", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "modality", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "userId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "fromUserId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "toUserId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "startDate", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "endDate", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GetCashTransfersQueryDto.prototype, "pendingIncident", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GetCashTransfersQueryDto.prototype, "page", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GetCashTransfersQueryDto.prototype, "limit", void 0);
//# sourceMappingURL=cash.dto.js.map