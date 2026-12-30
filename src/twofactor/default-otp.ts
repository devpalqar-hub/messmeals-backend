import { Logger } from '@nestjs/common';

const logger = new Logger('DefaultOtp');

/**
 * True when `otp` is the DEFAULT_OTP from .env, which logs in any phone number
 * whatever code WhatsApp sent. Off when DEFAULT_OTP is unset. Anyone who knows
 * the value can open any account, so leave it unset in production.
 */
export function isDefaultOtp(otp: string | undefined, phone: string): boolean {
  const defaultOtp = process.env.DEFAULT_OTP?.trim();
  if (!defaultOtp || otp?.trim() !== defaultOtp) return false;
  logger.warn(`Default OTP used for phone ending ${phone.slice(-4)}`);
  return true;
}
