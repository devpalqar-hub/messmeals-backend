import { Module } from '@nestjs/common';
import { AddressController } from './user-address.controller';
import { AddressService } from './user-address.service';
import { PlansService } from 'src/plans/plans.service';
import { S3Module } from 'src/s3/s3.module';

@Module({
  imports: [S3Module],
  controllers: [AddressController],
  providers: [PlansService, AddressService],
  exports: [AddressService],
})
export class AddressModule {}
