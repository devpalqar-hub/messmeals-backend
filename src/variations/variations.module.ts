import { Module } from '@nestjs/common';
import { VariationService } from './variations.service';
import { VariationController } from './variations.contollers';

@Module({
  controllers: [VariationController],
  providers: [VariationService],
})
export class VariationModule {}
