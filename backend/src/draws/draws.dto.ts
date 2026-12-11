import { Type } from 'class-transformer';
import { ArrayMinSize, IsDateString, IsInt, IsOptional, IsString, Length, Min, ValidateNested } from 'class-validator';

export class WinnerEntryDto {
  @IsString() prizeId: string;
  @IsInt() @Min(0) number: number;
}

export class CreateDrawDto {
  @IsDateString() drawnAt: string;
  @IsOptional() @IsString() @Length(0, 2000) notes?: string;
  @ValidateNested({ each: true }) @Type(() => WinnerEntryDto) @ArrayMinSize(1) winners: WinnerEntryDto[];
}

export class CheckNumberDto {
  @IsInt() @Min(0) number: number;
}
