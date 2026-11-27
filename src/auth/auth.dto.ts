import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

export class SignInDto {
  @IsEmail()
  email: string;

  @IsString()
  @MaxLength(200)
  password: string;

  /** Stay signed in on this device (30 days instead of 12 hours). */
  @IsOptional()
  @IsBoolean()
  remember?: boolean;
}
