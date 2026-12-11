import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { createHash, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import { PrismaService } from 'src/prisma/prisma.service';
import { VerifyOtpResponse } from './twofactor.types';
import { normalizePhoneForWhatsApp as normalizeWhatsAppDigits } from './phone-otp.util';

/** Prefix used to identify WhatsApp OTP session IDs */
export const WHATSAPP_SESSION_PREFIX = 'WA-';

@Injectable()
export class WhatsAppOtpService {
  private readonly logger = new Logger(WhatsAppOtpService.name);

  constructor(private readonly prisma: PrismaService) {}

  isWhatsAppSession(sessionId?: string | null): boolean {
    return Boolean(sessionId && sessionId.startsWith(WHATSAPP_SESSION_PREFIX));
  }

  /**
   * Normalizes phone inputs into Meta Cloud API format (country code + digits, no `+`).
   */
  normalizePhoneForWhatsApp(phone: string, countryCode?: string): string {
    return normalizeWhatsAppDigits(phone, countryCode);
  }

  async sendOtp(
    phone: string,
    options?: { countryCode?: string },
  ): Promise<{ sessionId: string; messageId: string }> {
    const config = this.getConfig();
    if (!config.accessToken || !config.phoneNumberId || !config.templateName) {
      throw new Error('WhatsApp Cloud API configuration is incomplete');
    }

    const normalizedPhone = this.normalizePhoneForWhatsApp(
      phone,
      options?.countryCode,
    );
    const rawSessionId = randomUUID();
    const otp = String(randomInt(100000, 1000000));
    const otpHash = this.hashOtp(rawSessionId, otp);
    const expiresAt = new Date(Date.now() + config.expiryMinutes * 60 * 1000);

    await this.prisma.whatsAppOtpSession.create({
      data: {
        id: rawSessionId,
        phone: phone.trim(),
        normalizedPhone,
        otpHash,
        expiresAt,
        maxAttempts: config.maxAttempts,
      },
    });

    const components: Array<Record<string, unknown>> = [
      {
        type: 'body',
        parameters: [{ type: 'text', text: otp }],
      },
    ];

    if (config.includeButton) {
      components.push({
        type: 'button',
        sub_type: 'url',
        index: '0',
        parameters: [{ type: 'text', text: otp }],
      });
    }

    const url = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`;
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'template',
      template: {
        name: config.templateName,
        language: { code: config.templateLanguage },
        components,
      },
    };

    try {
      this.logger.log(`Sending OTP via WhatsApp to ${normalizedPhone}`);
      const { data } = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      });

      const messageId = data?.messages?.[0]?.id;
      if (!messageId) {
        throw new Error('Meta WhatsApp API did not return a message ID');
      }

      await this.prisma.whatsAppOtpSession
        .update({
          where: { id: rawSessionId },
          data: { providerMessageId: messageId },
        })
        .catch(() => undefined);

      return {
        sessionId: `${WHATSAPP_SESSION_PREFIX}${rawSessionId}`,
        messageId,
      };
    } catch (err: any) {
      await this.prisma.whatsAppOtpSession
        .delete({ where: { id: rawSessionId } })
        .catch(() => undefined);

      const statusCode = err?.response?.status;
      const safeMsg =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Unknown WhatsApp API error';
      throw new Error(
        statusCode ? `WhatsApp API (${statusCode}): ${safeMsg}` : safeMsg,
      );
    }
  }

  async verifyOtp(
    sessionId: string,
    otp: string,
    phone?: string,
  ): Promise<VerifyOtpResponse> {
    const rawSessionId = this.isWhatsAppSession(sessionId)
      ? sessionId.slice(WHATSAPP_SESSION_PREFIX.length)
      : sessionId;
    const trimmedOtp = (otp ?? '').trim();

    if (!rawSessionId || !trimmedOtp) {
      return { Status: 'Error', Details: 'Invalid OTP' };
    }

    const session = await this.prisma.whatsAppOtpSession.findUnique({
      where: { id: rawSessionId },
    });

    if (!session) {
      return { Status: 'Error', Details: 'Invalid or expired OTP session' };
    }

    if (phone && !this.doesPhoneMatchSession(phone, session)) {
      return {
        Status: 'Error',
        Details: 'OTP session does not match phone number',
      };
    }

    if (session.verified) {
      return { Status: 'Error', Details: 'OTP already used' };
    }

    if (new Date() > session.expiresAt) {
      return { Status: 'Error', Details: 'OTP expired' };
    }

    if (session.attempts >= session.maxAttempts) {
      return { Status: 'Error', Details: 'Maximum OTP attempts exceeded' };
    }

    if (!this.verifyOtpHash(session.id, trimmedOtp, session.otpHash)) {
      await this.prisma.whatsAppOtpSession.updateMany({
        where: { id: session.id, verified: false },
        data: { attempts: { increment: 1 } },
      });
      return { Status: 'Error', Details: 'Invalid OTP' };
    }

    const claimed = await this.prisma.whatsAppOtpSession.updateMany({
      where: {
        id: session.id,
        verified: false,
        expiresAt: { gt: new Date() },
        attempts: { lt: session.maxAttempts },
      },
      data: {
        verified: true,
        attempts: { increment: 1 },
      },
    });

    if (claimed.count !== 1) {
      return { Status: 'Error', Details: 'Invalid or expired OTP session' };
    }

    return { Status: 'Success', Details: 'WhatsApp OTP verified' };
  }

  private doesPhoneMatchSession(
    phone: string,
    session: { phone: string; normalizedPhone: string },
  ): boolean {
    const trimmed = phone.trim();
    if (session.phone === trimmed) {
      return true;
    }

    try {
      return (
        this.normalizePhoneForWhatsApp(trimmed) === session.normalizedPhone
      );
    } catch {
      return false;
    }
  }

  private hashOtp(sessionId: string, otp: string): string {
    return createHash('sha256').update(`${sessionId}:${otp}`).digest('hex');
  }

  private verifyOtpHash(
    sessionId: string,
    otp: string,
    expectedHash: string,
  ): boolean {
    const actual = Buffer.from(this.hashOtp(sessionId, otp), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    if (actual.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(actual, expected);
  }

  private getConfig() {
    return {
      accessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim(),
      phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
      templateName: process.env.WHATSAPP_TEMPLATE_NAME?.trim(),
      templateLanguage:
        process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || 'en_US',
      apiVersion: process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0',
      includeButton:
        process.env.WHATSAPP_TEMPLATE_INCLUDE_BUTTON?.trim().toLowerCase() !==
        'false',
      expiryMinutes: this.parsePositiveInt(
        process.env.WHATSAPP_OTP_EXPIRY_MINUTES,
        10,
      ),
      maxAttempts: this.parsePositiveInt(
        process.env.WHATSAPP_OTP_MAX_ATTEMPTS,
        5,
      ),
    };
  }

  private parsePositiveInt(value: string | undefined, fallback: number): number {
    const parsed = Number.parseInt(value ?? '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}

