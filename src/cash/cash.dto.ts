import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsEnum,
  Min,
  IsBoolean,
  IsIn,
  IsInt,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  CashRegisterStatus,
  CashSessionStatus,
  CashMovementType,
  SalePaymentMethod,
} from '@prisma/client';

export class CreateCashRegisterDto {
  @IsString()
  @IsNotEmpty()
  storeId: string;

  @IsString()
  @IsNotEmpty()
  code: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsEnum(CashRegisterStatus)
  status?: CashRegisterStatus;
}

export class UpdateCashRegisterDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  code?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsEnum(CashRegisterStatus)
  status?: CashRegisterStatus;
}

export class OpenCashSessionDto {
  @IsString()
  @IsNotEmpty()
  cashRegisterId: string;

  @IsString()
  @IsNotEmpty()
  storeId: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'El fondo inicial no puede ser negativo' })
  openingCashAmount: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CloseCashSessionDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'El monto contado no puede ser negativo' })
  countedCashAmount: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  lastMovementCount?: number;
}

export class CreateCashMovementDto {
  @IsIn(['CASH_IN', 'CASH_OUT'], {
    message: 'El tipo de movimiento manual debe ser CASH_IN o CASH_OUT',
  })
  type: 'CASH_IN' | 'CASH_OUT';

  @Type(() => Number)
  @IsNumber()
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  amount: number;

  @IsString()
  @IsNotEmpty({ message: 'El motivo es obligatorio' })
  reason: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReceiptConfigDto {
  @IsString()
  @IsNotEmpty({ message: 'El nombre comercial es obligatorio' })
  businessName: string;

  @IsOptional()
  @IsString()
  secondaryText?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  footerMessage?: string;

  @IsOptional()
  @IsIn(['58mm', '80mm', 'a4'])
  paperWidth?: '58mm' | '80mm' | 'a4';

  @IsOptional()
  @IsBoolean()
  showLogo?: boolean;

  @IsOptional()
  @IsBoolean()
  showProductCode?: boolean;

  @IsOptional()
  @IsBoolean()
  showCustomer?: boolean;

  @IsOptional()
  @IsBoolean()
  showCashier?: boolean;

  @IsOptional()
  @IsBoolean()
  showStore?: boolean;

  @IsOptional()
  @IsBoolean()
  showPaymentMethods?: boolean;

  @IsOptional()
  @IsString()
  series?: string;
}

export class GetCashSessionsQueryDto {
  @IsOptional()
  @IsString()
  storeId?: string;

  @IsOptional()
  @IsString()
  cashRegisterId?: string;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsEnum(CashSessionStatus)
  status?: CashSessionStatus;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number;
}

export class GetCashMovementsQueryDto {
  @IsOptional()
  @IsString()
  cashSessionId?: string;

  @IsOptional()
  @IsString()
  storeId?: string;

  @IsOptional()
  @IsEnum(CashMovementType)
  type?: CashMovementType;

  @IsOptional()
  @IsEnum(SalePaymentMethod)
  paymentMethod?: SalePaymentMethod;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number;
}

// =========================================================================
// TRANSFERENCIAS DE CAJA Y RELEVO DE CAJEROS (DTOs)
// =========================================================================

export class CreateCashTransferDto {
  @IsOptional()
  @IsString()
  cashSessionId?: string;

  @IsOptional()
  @IsString()
  cashRegisterId?: string;

  @IsOptional()
  @IsString()
  storeId?: string;

  @IsOptional()
  @IsString()
  toUserId?: string;

  @IsIn(['NORMAL', 'EXCEPTIONAL'], {
    message: 'La modalidad de transferencia debe ser NORMAL o EXCEPTIONAL',
  })
  modality: 'NORMAL' | 'EXCEPTIONAL';

  @IsString()
  @IsNotEmpty({ message: 'El motivo de la transferencia es obligatorio' })
  reason: string;

  @IsOptional()
  @IsString()
  observations?: string;

  @IsOptional()
  @IsBoolean()
  confirmDelivery?: boolean;

  @IsOptional()
  @IsBoolean()
  confirmDeliveryNow?: boolean;
}

export class ConfirmDeliveryCashTransferDto {
  @IsOptional()
  @IsString()
  observations?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  cashierPassword?: string;
}

export class ApproveCashTransferDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'El saldo contado no puede ser negativo' })
  countedCashAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'El saldo contado no puede ser negativo' })
  countedAmount?: number;

  @IsOptional()
  @IsBoolean()
  skipArqueo?: boolean;

  @IsOptional()
  @IsBoolean()
  withoutArqueo?: boolean;

  @IsOptional()
  @IsString()
  noArqueoJustification?: string;

  @IsOptional()
  @IsString()
  noArqueoReason?: string;

  @IsOptional()
  @IsString()
  authorizationNotes?: string;

  @IsOptional()
  @IsString()
  differenceNotes?: string;

  @IsOptional()
  @IsString()
  arqueoObservations?: string;

  @IsOptional()
  @IsString()
  observations?: string;
}

export class RejectCashTransferDto {
  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  rejectionReason?: string;
}

export class CancelCashTransferDto {
  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  cancellationReason?: string;
}

export class ConfirmReceptionCashTransferDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'El saldo contado no puede ser negativo' })
  countedCashAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'El saldo contado no puede ser negativo' })
  countedAmount?: number;

  @IsOptional()
  @IsBoolean()
  acceptedConformity?: boolean;

  @IsOptional()
  @IsString()
  differenceNotes?: string;

  @IsOptional()
  @IsString()
  arqueoObservations?: string;

  @IsOptional()
  @IsString()
  observations?: string;
}

export class ResolveTransferIncidentDto {
  @IsString()
  @IsNotEmpty({ message: 'Debe registrar la nota de resolución de la incidencia' })
  resolutionNotes: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  countedCashAmount?: number;
}

export class GetCashTransfersQueryDto {
  @IsOptional()
  @IsString()
  storeId?: string;

  @IsOptional()
  @IsString()
  cashRegisterId?: string;

  @IsOptional()
  @IsString()
  cashSessionId?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  modality?: string;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  fromUserId?: string;

  @IsOptional()
  @IsString()
  toUserId?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsString()
  pendingIncident?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number;
}

