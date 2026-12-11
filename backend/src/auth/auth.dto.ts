import { IsString, Length, Matches } from 'class-validator';

export class LoginDto {
  @IsString() @Length(3, 50) username: string;
  @IsString() @Length(1, 200) password: string;
}

export class CreateAdminDto {
  @Matches(/^[a-z0-9._-]{3,50}$/, { message: 'Identifiant : 3-50 caractères a-z, 0-9, . _ -' })
  username: string;
  @IsString() @Length(2, 100) displayName: string;
  @IsString() @Length(10, 200, { message: 'Mot de passe : 10 caractères minimum' })
  password: string;
}
