/** Keys whose values must never reach a log. Compared lower-case, without - or _. */
const SENSITIVE =
  /password|otp|token|authorization|secret|apikey|signature|cookie/;

/** Deep-copies a value with sensitive fields masked. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, val]) => [
        key,
        SENSITIVE.test(key.toLowerCase().replace(/[-_]/g, ''))
          ? '[REDACTED]'
          : redact(val),
      ]),
    );
  }
  return value;
}
