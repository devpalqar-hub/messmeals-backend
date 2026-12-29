import {
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
} from 'class-validator';
import { DeliveryStatus } from '@prisma/client';

export class AssignDeliveryPartnerDto {
  @IsString()
  partnerId: string;
}

// Phase 2.
// Delivery Partner Assigning to Orders Booked by user through their application.
export class AssignDeliveryPartnerPhs2Dto {
  //deliverypartner profile id
  @IsString()
  partnerId: string;

  @IsString()
  subscptnId: string;
}

export class AssignDeliveryPartnerToDeliveriesDto {
  @IsString()
  partnerId: string;

  // Option 1: assign for specific deliveries
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  deliveryIds?: string[];

  // Option 2: assign for a subscription (date filtered)
  @IsOptional()
  @IsString()
  subscriptionId?: string;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;
}

// Mess admin changes the delivery partner assigned to an existing subscription/plan —
// moves the subscription's still-PENDING deliveries over to the new partner.
export class ChangeSubscriptionPartnerDto {
  @IsString()
  subscriptionId: string;

  // New delivery partner's DeliveryPartnerProfile id
  @IsString()
  partnerId: string;
}
