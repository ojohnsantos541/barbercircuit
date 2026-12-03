/**
 * Removes common authentication credentials from error text before it is
 * rendered in the browser or sent to application/preview telemetry.
 */
export function redactSensitiveText(value: string): string {
  return value
    .replace(
      /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
      "[JWT REDACTED]",
    )
    .replace(
      /\bsb_(?:publishable|secret)_[A-Za-z0-9_-]+\b/g,
      "[SUPABASE KEY REDACTED]",
    )
    .replace(/\b(authorization\s*[:=]\s*bearer\s+|bearer\s+)\S+/gi, "$1[REDACTED]")
    .replace(
      /\b(access_token|refresh_token|id_token|api_key|apikey|secret_key)(\s*[:=]\s*["']?)[^\s"',;&}]+/gi,
      "$1$2[REDACTED]",
    );
}
