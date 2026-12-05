/** Only call after auth.getUser(token) has validated the bearer with Supabase. */
export function hasRecentAuthentication(token: string, userId: string, now: number): boolean {
  try {
    const part = token.split(".")[1];
    if (!part) return false;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const claims: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
    if (!claims || typeof claims !== "object" || !("sub" in claims) || claims.sub !== userId) return false;

    let authTime: unknown;
    if ("auth_time" in claims) {
      // An explicit claim must be valid; never bypass it with another timestamp.
      authTime = claims.auth_time;
    } else if ("amr" in claims && Array.isArray(claims.amr)) {
      const timestamps = claims.amr.flatMap((entry: unknown) => {
        if (!entry || typeof entry !== "object" || !("method" in entry) || !("timestamp" in entry)) return [];
        if (typeof entry.method !== "string" || !["password", "oauth", "otp", "totp", "sso/saml"].includes(entry.method)) return [];
        return typeof entry.timestamp === "number" && Number.isSafeInteger(entry.timestamp) && entry.timestamp > 0 ? [entry.timestamp] : [];
      });
      if (timestamps.length) authTime = Math.max(...timestamps);
    }
    // iat/issued_at and token_refresh are deliberately not authentication evidence.
    return typeof authTime === "number" && Number.isSafeInteger(authTime) && authTime > 0
      && Number.isFinite(now) && now - authTime <= 600 && authTime <= now + 60;
  } catch {
    return false;
  }
}