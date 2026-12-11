import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { OTP_CHANNELS, OtpChannel } from 'src/twofactor/twofactor.types';

export class LoginDto {
  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @MinLength(10)
  phone: string;

  @ApiPropertyOptional({
    enum: OTP_CHANNELS,
    default: 'whatsapp',
    description:
      'Preferred OTP channel. Defaults to whatsapp with automatic 2Factor SMS fallback.',
  })
  @IsOptional()
  @IsIn(OTP_CHANNELS)
  channel?: OtpChannel;
}
