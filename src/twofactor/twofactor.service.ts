import { Injectable, Logger, Optional } from '@nestjs/common';
import axios from 'axios';
import { randomUUID } from 'crypto';
import {
  OtpChannel,
  SendOtpOptions,
  SendOtpResponse,
  VerifyOtpResponse,
} from './twofactor.types';
import {
  WHATSAPP_SESSION_PREFIX,
  WhatsAppOtpService,
} from './whatsapp-otp.service';
import { isIndianPhone } from './phone-otp.util';

export { OTP_CHANNELS } from './twofactor.types';
export type {
  OtpChannel,
  SendOtpOptions,
  SendOtpResponse,
  VerifyOtpResponse,
} from './twofactor.types';

/** OTP to use as a fallback when both WhatsApp and 2factor SMS gateways fail */
export const DEFAULT_FALLBACK_OTP = '759409';

/** Prefix used to identify fallback session IDs */
const FALLBACK_SESSION_PREFIX = 'FALLBACK-';

@Injectable()
export class TwoFactorService {
  private readonly logger = new Logger(TwoFactorService.name);

  constructor(
    @Optional() private readonly whatsAppOtpService?: WhatsAppOtpService,
  ) {}

  /**
   * Sends an OTP, defaulting to WhatsApp Cloud API.
   * - International (non-+91) numbers are always sent via WhatsApp (never 2Factor SMS).
   * - Indian (+91) numbers use WhatsApp first and fall back to 2Factor SMS on failure,
   *   or use 2Factor SMS directly when channel === 'sms'.
   */
  async sendOtp(
    phone: string,
    options?: SendOtpOptions,
  ): Promise<SendOtpResponse> {
    const isIndian = isIndianPhone(phone, options?.countryCode);
    const requestedChannel: OtpChannel = options?.channel ?? 'whatsapp';

    if (!isIndian && requestedChannel === 'sms') {
      this.logger.log(
        `International number (${phone}) requested SMS OTP; routing via WhatsApp instead of 2Factor SMS.`,
      );
    }

    const effectiveChannel: OtpChannel = isIndian
      ? requestedChannel
      : 'whatsapp';

    if (effectiveChannel === 'whatsapp') {
      if (this.whatsAppOtpService) {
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
          if (!isIndian) {
            this.logger.warn(
              `WhatsApp OTP failed for international number ${phone}: ${err?.message ?? 'Unknown error'}. Skipping 2factor SMS fallback and using default fallback OTP.`,
            );
            return this.buildFallbackResponse();
          }

          this.logger.warn(
            `WhatsApp OTP failed for ${phone}: ${err?.message ?? 'Unknown error'}. Falling back to 2factor SMS.`,
          );
        }
      } else {
        if (!isIndian) {
          this.logger.warn(
            `WhatsAppOtpService not available for international number ${phone}. Skipping 2factor SMS fallback and using default fallback OTP.`,
          );
          return this.buildFallbackResponse();
        }

        this.logger.warn(
          `WhatsAppOtpService not available for ${phone}. Falling back to 2factor SMS.`,
        );
      }

      return this.sendViaTwoFactor(phone, true);
    }

    return this.sendViaTwoFactor(phone, false);
  }

  async sendWhatsAppOtp(
    phone: string,
    countryCode?: string,
  ): Promise<SendOtpResponse> {
    return this.sendOtp(phone, { channel: 'whatsapp', countryCode });
  }

  async sendSmsOtp(
    phone: string,
    countryCode?: string,
  ): Promise<SendOtpResponse> {
    return this.sendOtp(phone, { channel: 'sms', countryCode });
  }

  private buildFallbackResponse(): SendOtpResponse {
    return {
      Details: `${FALLBACK_SESSION_PREFIX}${randomUUID()}`,
      Status: 'Error',
      channel: 'fallback',
      fallbackUsed: true,
      _fallback: true,
      _fallbackOtp: DEFAULT_FALLBACK_OTP,
    };
  }

  private async sendViaTwoFactor(
    phone: string,
    fallbackUsed: boolean,
  ): Promise<SendOtpResponse> {
    const apiKey = process.env.TWO_FACTOR_API_KEY?.trim();
    const templateName = process.env.TEMPLATE_NAME?.trim();
    const trimmedPhone = phone.trim();

    this.logger.log(`Sending OTP via 2factor SMS to ${trimmedPhone}`);
    try {
      if (!apiKey || !templateName) {
        throw new Error('2factor SMS configuration is incomplete');
      }

      const url = `https://2factor.in/API/V1/${apiKey}/SMS/${trimmedPhone}/AUTOGEN/${templateName}`;
      const { data } = await axios.get(url, { timeout: 10000 });
      if (!data?.Details || data?.Status === 'Error') {
        throw new Error(data?.Details || '2factor SMS API returned an error');
      }

      return {
        ...data,
        channel: 'sms',
        fallbackUsed,
      };
    } catch (err: any) {
      const safeError =
        err?.response?.data?.Details ||
        err?.message ||
        'Unknown 2factor SMS error';
      this.logger.warn(
        `2factor SMS failed for ${trimmedPhone}: ${safeError}. Falling back to default OTP.`,
      );
      return this.buildFallbackResponse();
    }
  }

  async verifyOtp(
    sessionId: string,
    otp: string,
    phone?: string,
  ): Promise<VerifyOtpResponse> {
    if (!sessionId || !otp) {
      return { Status: 'Error', Details: 'Invalid OTP' };
    }

    // If this was a fallback session, verify against the known fallback OTP
    if (sessionId.startsWith(FALLBACK_SESSION_PREFIX)) {
      return otp === DEFAULT_FALLBACK_OTP
        ? { Status: 'Success', Details: 'Fallback OTP verified' }
        : { Status: 'Error', Details: 'Invalid OTP' };
    }

    // WhatsApp Cloud API sessions are verified locally against whatsapp_otp_sessions
    if (sessionId.startsWith(WHATSAPP_SESSION_PREFIX)) {
      if (!this.whatsAppOtpService) {
        this.logger.warn(
          `WhatsAppOtpService not available to verify session ${sessionId}`,
        );
        return { Status: 'Error', Details: 'WhatsApp OTP verification unavailable' };
      }
      return this.whatsAppOtpService.verifyOtp(sessionId, otp, phone);
    }

    // If the user enters the default fallback OTP (e.g. SMS gateway failed earlier
    // but stored a real sessionId), bypass the 2factor API call and treat as success.
    if (otp === DEFAULT_FALLBACK_OTP) {
      this.logger.log(
        `Bypassing 2factor API — fallback OTP accepted for session ${sessionId}`,
      );
      return { Status: 'Success', Details: 'Fallback OTP verified' };
    }

    const apiKey = process.env.TWO_FACTOR_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('TWO_FACTOR_API_KEY is not configured');
    }

    const url = `https://2factor.in/API/V1/${apiKey}/SMS/VERIFY/${sessionId}/${otp}`;
    try {
      const { data } = await axios.get(url, { timeout: 10000 });
      return data; // returns success/fail
    } catch (err: any) {
      const safeError =
        err?.response?.data?.Details ||
        err?.message ||
        'Unknown 2factor verify error';
      this.logger.warn(
        `2factor verify failed for session ${sessionId}: ${safeError}`,
      );
      throw err;
    }
  }
}
