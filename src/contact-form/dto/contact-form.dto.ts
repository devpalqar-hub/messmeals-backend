import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';

export class CreateContactFormDto {
  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @IsNotEmpty()
  Name: string;

  @ApiProperty({ example: '+919876543217' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiProperty({ example: 'john@example.com' })
  @IsString()
  @IsNotEmpty()
  email: string;

  @ApiPropertyOptional({ example: 'Need help with subscription' })
  @IsOptional()
  @IsString()
  message?: string;

  @ApiProperty({ example: 'Super Meals' })
  @IsString()
  @IsNotEmpty()
  messname: string;

  @ApiProperty({ example: 'India' })
  @IsString()
  @IsNotEmpty()
  country: string;

  @ApiPropertyOptional({ example: '123456' })
  @IsOptional()
  @IsString()
  pincode?: string;
}
