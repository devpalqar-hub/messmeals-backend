export const OTP_CHANNELS = ['whatsapp', 'sms'] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

export interface SendOtpOptions {
  /** Accepted for older clients but ignored: every OTP goes over WhatsApp. */
  channel?: OtpChannel;
  /** Optional ISO country code ('IN' | 'AE' | 'QA') used when formatting local numbers for WhatsApp. */
  countryCode?: string;
}

export interface SendOtpResponse {
  Details: string;
  Status?: string;
  channel?: OtpChannel;
  fallbackUsed?: boolean;
}

export interface VerifyOtpResponse {
  Status: string;
  Details?: string;
}
