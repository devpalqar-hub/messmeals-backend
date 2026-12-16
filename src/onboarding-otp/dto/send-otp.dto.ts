import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsIn, IsOptional, Matches } from 'class-validator';
import { OTP_CHANNELS, OtpChannel } from 'src/twofactor/twofactor.types';

export class SendOtpDto {
  @ApiProperty({ example: '+919000001001', description: 'Phone number in E.164 format' })
  @IsString()
  phone!: string;

  @ApiPropertyOptional({
    example: 'IN',
    description:
      '2-letter ISO country code (e.g. IN, AE, QA, US, GB, SA). If omitted, inferred from E.164 phone prefix.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{2}$/, {
    message: 'countryCode must be a 2-letter ISO country code',
  })
  countryCode?: string;

  @ApiPropertyOptional({
    enum: OTP_CHANNELS,
    default: 'whatsapp',
    description:
      'Preferred OTP channel. Defaults to whatsapp (2Factor SMS fallback applies to India +91 only; international numbers always use WhatsApp).',
  })
  @IsOptional()
  @IsIn(OTP_CHANNELS)
  channel?: OtpChannel;
}

export class VerifyOtpDto {
  @ApiProperty({ example: '+919000001001' })
  @IsString()
  phone!: string;

  @ApiProperty({ example: '482615', description: '6-digit OTP' })
  @IsString()
  otp!: string;
}

export class ResendOtpDto {
  @ApiProperty({ example: '+919000001001' })
  @IsString()
  phone!: string;

  @ApiPropertyOptional({
    example: 'IN',
    description: '2-letter ISO country code (e.g. IN, AE, QA, US, GB, SA)',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{2}$/, {
    message: 'countryCode must be a 2-letter ISO country code',
  })
  countryCode?: string;

  @ApiPropertyOptional({
    enum: OTP_CHANNELS,
    default: 'whatsapp',
    description:
      'Preferred OTP channel. Defaults to whatsapp (international numbers always use WhatsApp).',
  })
  @IsOptional()
  @IsIn(OTP_CHANNELS)
  channel?: OtpChannel;
}
