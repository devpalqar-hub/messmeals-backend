import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString } from 'class-validator';
import { OTP_CHANNELS, OtpChannel } from 'src/twofactor/twofactor.types';

export class MessOwnerSignupDto {
  @ApiProperty({
    example: 'Suresh',
    description:
      'Contact / owner name (alias of ownerName if ownerName is omitted).',
  })
  @IsString()
  name!: string;

  @ApiPropertyOptional({
    example: 'Suresh Kumar',
    description: 'Owner name (optional; if omitted, `name` will be used).',
  })
  @IsOptional()
  @IsString()
  ownerName?: string;

  @ApiProperty({ example: '+919895728129' })
  @IsString()
  phone!: string;

  @ApiProperty({ example: 'owner@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Edappally, Kochi' })
  @IsString()
  address!: string;

  @ApiPropertyOptional({
    example: 'Ernakulam',
    description: 'District name (must exist in Districts table).',
  })
  @IsOptional()
  @IsString()
  district?: string;

  @ApiPropertyOptional({ example: '682024', description: 'Postal / ZIP code.' })
  @IsOptional()
  @IsString()
  zipcode?: string;

  /** Alias for zipcode — accepted if the client sends `postcode` instead of `zipcode`. */
  @ApiPropertyOptional({
    example: '682024',
    description: 'Alias for zipcode (sent by the mobile app as postcode).',
  })
  @IsOptional()
  @IsString()
  postcode?: string;

  @ApiProperty({ example: 'Annapoorna Mess' })
  @IsString()
  messName!: string;

  @ApiProperty({ example: '123456', description: 'OTP received on phone.' })
  @IsString()
  otp!: string;
}

export class MessOwnerSendOtpDto {
  @ApiProperty({
    example: 'Suresh',
    description:
      'Contact / owner name (alias of ownerName if ownerName is omitted).',
  })
  @IsString()
  name!: string;

  @ApiPropertyOptional({
    example: 'Suresh Kumar',
    description: 'Owner name (optional; if omitted, `name` will be used).',
  })
  @IsOptional()
  @IsString()
  ownerName?: string;

  @ApiProperty({ example: '+919895728129' })
  @IsString()
  phone!: string;

  @ApiProperty({ example: 'owner@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Edappally, Kochi' })
  @IsString()
  address!: string;

  @ApiPropertyOptional({
    example: 'Ernakulam',
    description: 'District name (must exist in Districts table).',
  })
  @IsOptional()
  @IsString()
  district?: string;

  @ApiPropertyOptional({ example: '682024', description: 'Postal / ZIP code.' })
  @IsOptional()
  @IsString()
  zipcode?: string;

  /** Alias for zipcode — accepted if the client sends `postcode` instead of `zipcode`. */
  @ApiPropertyOptional({
    example: '682024',
    description: 'Alias for zipcode (sent by the mobile app as postcode).',
  })
  @IsOptional()
  @IsString()
  postcode?: string;

  @ApiProperty({ example: 'Annapoorna Mess' })
  @IsString()
  messName!: string;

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
