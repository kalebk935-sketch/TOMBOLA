import { Equals, IsBoolean, IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';
import { PaymentOperator, PaymentStatus } from '@prisma/client';

// Reçu en multipart/form-data avec le fichier « proof ».
export class SubmitProofDto {
  @IsString() @Length(6, 20) code: string;
  @IsString() @Length(9, 20) phone: string;
  @IsEnum(PaymentOperator) operator: PaymentOperator;
  @IsString() @Matches(/^[A-Za-z0-9.\-]{4,40}$/, { message: 'Identifiant de transaction invalide' }) transactionRef: string;
  @IsString() @Length(9, 20) senderPhone: string;
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'Montant invalide' }) amount: string;
}

export class ApproveDto {
  // L'administrateur doit confirmer avoir vu la transaction sur le compte de l'opérateur.
  @IsBoolean() @Equals(true, { message: 'Confirmez la vérification sur le compte opérateur' }) verifiedOnOperatorAccount: boolean;
}

export class RejectDto {
  @IsString() @Length(5, 300) reason: string;
}

export class ListPaymentsQuery {
  @IsOptional() @IsEnum(PaymentStatus) status?: PaymentStatus;
  @IsOptional() @IsString() raffleId?: string;
}
