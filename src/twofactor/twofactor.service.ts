import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  SendOtpOptions,
  SendOtpResponse,
  VerifyOtpResponse,
} from './twofactor.types';
import {
  WHATSAPP_SESSION_PREFIX,
  WhatsAppOtpService,
} from './whatsapp-otp.service';

export { OTP_CHANNELS } from './twofactor.types';
export type {
  OtpChannel,
  SendOtpOptions,
  SendOtpResponse,
  VerifyOtpResponse,
} from './twofactor.types';

@Injectable()
export class TwoFactorService {
  private readonly logger = new Logger(TwoFactorService.name);

  constructor(private readonly whatsAppOtpService: WhatsAppOtpService) {}

  /**
   * Live OTP delivery is active whenever WhatsApp Cloud API credentials are
   * present in `.env`, regardless of `NODE_ENV`. A leftover TWO_FACTOR_API_KEY
   * also counts, so a server that only had SMS set up fails loudly instead of
   * silently switching to the dev OTP.
   */
  isConfigured(): boolean {
    return Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() ||
        process.env.TWO_FACTOR_API_KEY?.trim(),
    );
  }

  /**
   * Sends an OTP over WhatsApp Cloud API, for every country. There is no SMS or
   * fallback code: if WhatsApp fails, the request fails.
   * `options.channel` is still accepted from older clients but ignored.
   */
  async sendOtp(
    phone: string,
    options?: SendOtpOptions,
  ): Promise<SendOtpResponse> {
    try {
      const wa = await this.whatsAppOtpService.sendOtp(phone, {
        countryCode: options?.countryCode,
      });
      return {
        Status: 'Success',
        Details: wa.sessionId,
        channel: 'whatsapp',
        fallbackUsed: false,
      };
    } catch (err: any) {
      this.logger.warn(
        `WhatsApp OTP failed for ${phone}: ${err?.message ?? 'Unknown error'}.`,
      );
      throw new ServiceUnavailableException(
        'Could not send the OTP on WhatsApp. Please try again.',
      );
    }
  }

  async verifyOtp(
    sessionId: string,
    otp: string,
    phone?: string,
  ): Promise<VerifyOtpResponse> {
    if (!otp || !sessionId?.startsWith(WHATSAPP_SESSION_PREFIX)) {
      return { Status: 'Error', Details: 'Invalid OTP' };
    }

    return this.whatsAppOtpService.verifyOtp(sessionId, otp, phone);
  }
}
