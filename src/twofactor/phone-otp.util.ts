/**
 * ISO 3166-1 alpha-2 country codes mapped to ITU-T E.164 calling codes (digits only).
 * Supports Indian (IN), GCC (AE, QA, SA, KW, OM, BH), and global international numbers.
 */
export const ISO_COUNTRY_CALLING_CODES: Record<string, string> = {
  AF: '93',
  AL: '355',
  DZ: '213',
  AS: '1',
  AD: '376',
  AO: '244',
  AG: '1',
  AR: '54',
  AM: '374',
  AW: '297',
  AU: '61',
  AT: '43',
  AZ: '994',
  BS: '1',
  BH: '973',
  BD: '880',
  BB: '1',
  BY: '375',
  BE: '32',
  BZ: '501',
  BJ: '229',
  BM: '1',
  BT: '975',
  BO: '591',
  BA: '387',
  BW: '267',
  BR: '55',
  BN: '673',
  BG: '359',
  BF: '226',
  BI: '257',
  KH: '855',
  CM: '237',
  CA: '1',
  CV: '238',
  KY: '1',
  CF: '236',
  TD: '235',
  CL: '56',
  CN: '86',
  CO: '57',
  KM: '269',
  CG: '242',
  CD: '243',
  CR: '506',
  CI: '225',
  HR: '385',
  CU: '53',
  CY: '357',
  CZ: '420',
  DK: '45',
  DJ: '253',
  DM: '1',
  DO: '1',
  EC: '593',
  EG: '20',
  SV: '503',
  GQ: '240',
  ER: '291',
  EE: '372',
  SZ: '268',
  ET: '251',
  FJ: '679',
  FI: '358',
  FR: '33',
  GA: '241',
  GM: '220',
  GE: '995',
  DE: '49',
  GH: '233',
  GR: '30',
  GD: '1',
  GU: '1',
  GT: '502',
  GN: '224',
  GW: '245',
  GY: '592',
  HT: '509',
  HN: '504',
  HK: '852',
  HU: '36',
  IS: '354',
  IN: '91',
  ID: '62',
  IR: '98',
  IQ: '964',
  IE: '353',
  IL: '972',
  IT: '39',
  JM: '1',
  JP: '81',
  JO: '962',
  KZ: '7',
  KE: '254',
  KI: '686',
  KP: '850',
  KR: '82',
  KW: '965',
  KG: '996',
  LA: '856',
  LV: '371',
  LB: '961',
  LS: '266',
  LR: '231',
  LY: '218',
  LI: '423',
  LT: '370',
  LU: '352',
  MO: '853',
  MG: '261',
  MW: '265',
  MY: '60',
  MV: '960',
  ML: '223',
  MT: '356',
  MR: '222',
  MU: '230',
  MX: '52',
  MD: '373',
  MC: '377',
  MN: '976',
  ME: '382',
  MA: '212',
  MZ: '258',
  MM: '95',
  NA: '264',
  NR: '674',
  NP: '977',
  NL: '31',
  NZ: '64',
  NI: '505',
  NE: '227',
  NG: '234',
  MK: '389',
  NO: '47',
  OM: '968',
  PK: '92',
  PW: '680',
  PS: '970',
  PA: '507',
  PG: '675',
  PY: '595',
  PE: '51',
  PH: '63',
  PL: '48',
  PT: '351',
  PR: '1',
  QA: '974',
  RO: '40',
  RU: '7',
  RW: '250',
  KN: '1',
  LC: '1',
  VC: '1',
  WS: '685',
  SM: '378',
  ST: '239',
  SA: '966',
  SN: '221',
  RS: '381',
  SC: '248',
  SL: '232',
  SG: '65',
  SK: '421',
  SI: '386',
  SB: '677',
  SO: '252',
  ZA: '27',
  SS: '211',
  ES: '34',
  LK: '94',
  SD: '249',
  SR: '597',
  SE: '46',
  CH: '41',
  SY: '963',
  TW: '886',
  TJ: '992',
  TZ: '255',
  TH: '66',
  TL: '670',
  TG: '228',
  TO: '676',
  TT: '1',
  TN: '216',
  TR: '90',
  TM: '993',
  UG: '256',
  UA: '380',
  AE: '971',
  GB: '44',
  US: '1',
  UY: '598',
  UZ: '998',
  VU: '678',
  VE: '58',
  VN: '84',
  YE: '967',
  ZM: '260',
  ZW: '263',
};

const EXACT_FULL_LENGTH_FOR_CODE: Record<string, number> = {
  '91': 12,
  '1': 11,
  '7': 11,
};

const PRIMARY_COUNTRY_FOR_CALLING_CODE: Record<string, string> = {
  '1': 'US',
  '7': 'RU',
  ...Object.fromEntries(
    Object.entries(ISO_COUNTRY_CALLING_CODES)
      .filter(([, dial]) => dial !== '1' && dial !== '7')
      .map(([iso, dial]) => [dial, iso]),
  ),
};

const CALLING_CODES_DESC = Object.keys(PRIMARY_COUNTRY_FOR_CALLING_CODE).sort(
  (a, b) => b.length - a.length,
);

export function isSupportedCountryCode(countryCode?: string): boolean {
  const code = countryCode?.trim().toUpperCase();
  return Boolean(code && ISO_COUNTRY_CALLING_CODES[code]);
}

export function hasValidCallingCode(digits: string): boolean {
  if (!digits || digits.startsWith('0')) {
    return false;
  }
  return CALLING_CODES_DESC.some((dial) => digits.startsWith(dial));
}

export function getCallingCodeForCountry(countryCode?: string): string {
  const code = countryCode?.trim().toUpperCase();
  if (code && ISO_COUNTRY_CALLING_CODES[code]) {
    return ISO_COUNTRY_CALLING_CODES[code];
  }
  const envDefault =
    (process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || '91').replace(/\D/g, '') ||
    '91';
  return envDefault;
}

function hasCallingCodeAlready(digits: string, callingCode: string): boolean {
  if (!digits.startsWith(callingCode) || digits.length > 15) {
    return false;
  }

  const exactLen = EXACT_FULL_LENGTH_FOR_CODE[callingCode];
  if (exactLen) {
    return digits.length === exactLen;
  }

  const minFullLen =
    callingCode === '86' ? 12 : Math.max(10, callingCode.length + 7);
  return digits.length >= minFullLen;
}

/**
 * Determines whether a phone number targets India (+91).
 * Any explicit non-+91 prefix, non-IN countryCode, or non-91 international digits
 * returns false so international OTPs can be routed exclusively via WhatsApp.
 */
export function isIndianPhone(phone: string, countryCode?: string): boolean {
  const raw = (phone ?? '').trim();
  if (!raw) {
    return (countryCode?.trim().toUpperCase() || 'IN') === 'IN';
  }

  if (raw.startsWith('+')) {
    const digits = raw.replace(/\D/g, '');
    return digits.startsWith('91') && digits.length === 12;
  }

  if (raw.startsWith('00')) {
    const digits = raw.replace(/\D/g, '').slice(2);
    return digits.startsWith('91') && digits.length === 12;
  }

  const normalizedCountry = countryCode?.trim().toUpperCase();
  if (normalizedCountry) {
    return normalizedCountry === 'IN';
  }

  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return true;
  }

  if (digits.length >= 11 && !digits.startsWith('0')) {
    return digits.startsWith('91') && digits.length === 12;
  }

  const envDefault =
    (process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || '91').replace(/\D/g, '') ||
    '91';
  return envDefault === '91';
}

/**
 * Infers an ISO country code (e.g. 'IN', 'AE', 'QA', 'US') when omitted.
 */
export function inferCountryCodeFromPhone(phone: string): string {
  try {
    const normalized = normalizePhoneForWhatsApp(phone);
    for (const dial of CALLING_CODES_DESC) {
      if (normalized.startsWith(dial)) {
        return PRIMARY_COUNTRY_FOR_CALLING_CODE[dial];
      }
    }
  } catch {
    // Fall back to default
  }
  return 'IN';
}

/**
 * Normalizes phone inputs into Meta Cloud API format (country code + digits, no `+`).
 */
export function normalizePhoneForWhatsApp(
  phone: string,
  countryCode?: string,
): string {
  const raw = (phone ?? '').trim();
  if (!raw) {
    throw new Error('Phone number is required for WhatsApp OTP');
  }

  if (raw.startsWith('+')) {
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) {
      throw new Error('Invalid E.164 phone number for WhatsApp OTP');
    }
    return digits;
  }

  if (raw.startsWith('00')) {
    const digits = raw.replace(/\D/g, '').slice(2);
    if (digits.length < 8 || digits.length > 15) {
      throw new Error('Invalid international phone number for WhatsApp OTP');
    }
    return digits;
  }

  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    throw new Error('Invalid phone number for WhatsApp OTP');
  }

  const normalizedCountry = countryCode?.trim().toUpperCase();
  const callingCode = getCallingCodeForCountry(normalizedCountry);

  if (normalizedCountry) {
    if (!digits.startsWith('0') && hasCallingCodeAlready(digits, callingCode)) {
      return digits;
    }
  } else if (
    digits.length >= 11 &&
    digits.length <= 15 &&
    !digits.startsWith('0')
  ) {
    return digits;
  }

  const localDigits = digits.replace(/^0+/, '');
  if (!localDigits) {
    throw new Error('Invalid phone number for WhatsApp OTP');
  }

  const combined = `${callingCode}${localDigits}`;
  if (combined.length < 8 || combined.length > 15) {
    throw new Error('Invalid phone number length for WhatsApp OTP');
  }

  return combined;
}

