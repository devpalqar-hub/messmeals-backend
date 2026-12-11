export const OTP_CHANNELS = ['whatsapp', 'sms'] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

export interface SendOtpOptions {
  /** Preferred OTP delivery channel. Defaults to 'whatsapp'. */
  channel?: OtpChannel;
  /** Optional ISO country code ('IN' | 'AE' | 'QA') used when formatting local numbers for WhatsApp. */
  countryCode?: string;
}

export interface SendOtpResponse {
  Details: string;
  Status?: string;
  channel?: OtpChannel | 'fallback';
  fallbackUsed?: boolean;
  _fallback?: boolean;
  _fallbackOtp?: string;
}

export interface VerifyOtpResponse {
  Status: string;
  Details?: string;
}
