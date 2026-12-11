import { PartialType, OmitType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { Currency, DiscountType, WinnerNameDisplay } from '@prisma/client';

const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/; // montant positif, 2 décimales max

export class CreateRaffleDto {
  @IsString() @Length(3, 120) name: string;
  @IsOptional() @IsString() @Length(0, 5000) description?: string;
  @IsOptional() @IsString() @Length(0, 20000) rules?: string;
  @IsOptional() @IsString() @Length(0, 2000) paymentInstructions?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsDateString() endsAt: string;
  @IsInt() @Min(1) @Max(200_000) ticketCount: number;
  @IsOptional() @IsInt() @Min(0) firstNumber?: number;
  @IsOptional() @IsInt() @Min(1) minPerOrder?: number;
  @IsOptional() @IsInt() @Min(1) maxPerOrder?: number;
  @IsOptional() @IsBoolean() allowMultipleWins?: boolean;
  @IsOptional() @IsEnum(WinnerNameDisplay) winnerNameDisplay?: WinnerNameDisplay;
}

export class UpdateRaffleDto extends PartialType(CreateRaffleDto) {}

export class CurrencyPriceDto {
  @IsEnum(Currency) currency: Currency;
  @IsBoolean() enabled: boolean;
  @Matches(AMOUNT, { message: 'Prix invalide' }) unitPrice: string;
}
export class SetCurrenciesDto {
  @ValidateNested({ each: true }) @Type(() => CurrencyPriceDto) @ArrayMinSize(1) items: CurrencyPriceDto[];
}

export class PrizeDto {
  @IsInt() @Min(1) rank: number;
  @IsString() @Length(2, 150) title: string;
  @IsOptional() @IsString() @Length(0, 2000) description?: string;
}

export class PackDto {
  @IsString() @Length(2, 80) name: string;
  @IsInt() @Min(2) quantity: number;
  @IsEnum(Currency) currency: Currency;
  @Matches(AMOUNT) price: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
}

export class PromotionDto {
  @IsString() @Length(2, 80) name: string;
  @IsEnum(Currency) currency: Currency;
  @IsEnum(DiscountType) discountType: DiscountType;
  @Matches(AMOUNT) value: string;
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
}
