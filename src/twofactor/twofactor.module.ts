import { Module } from '@nestjs/common';
import { TwoFactorService } from './twofactor.service';
import { WhatsAppOtpService } from './whatsapp-otp.service';

@Module({
  providers: [WhatsAppOtpService, TwoFactorService],
  exports: [WhatsAppOtpService, TwoFactorService],
})
export class TwoFactorModule {}
