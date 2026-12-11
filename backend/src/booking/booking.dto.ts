import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, Length, Min } from 'class-validator';
import { Currency } from '@prisma/client';

export class ReserveDto {
  @IsString() @Length(3, 100) fullName: string;
  @IsString() @Length(9, 20) phone: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsInt({ each: true }) @Min(0, { each: true }) numbers: number[];
  @IsEnum(Currency) currency: Currency;
  @IsOptional() @IsString() packId?: string;
}

export class OrderAccessDto {
  @IsString() @Length(6, 20) code: string;
  @IsString() @Length(9, 20) phone: string;
}
