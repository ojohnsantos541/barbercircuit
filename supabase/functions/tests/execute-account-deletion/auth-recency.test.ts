import { hasRecentAuthentication } from "../../execute-account-deletion/auth-recency.ts";

const userId = "91000000-0000-4000-8000-000000000001";
const now = 1_800_000_000;

function tokenWithClaims(claims: Record<string, unknown>): string {
  const payload = btoa(JSON.stringify(claims))
    .replace(/=/g, "")
    .replace(/\\+/g, "-")
    .replace(/\\//g, "_");
  return `header.${payload}.signature`;
}

Deno.test("accepts auth_time exactly at the 10-minute boundary", () => {
  const token = tokenWithClaims({ sub: userId, auth_time: now - 600 });
  if (!hasRecentAuthentication(token, userId, now)) {
    throw new Error("Expected authentication at exactly 600 seconds to be accepted");
  }
});

Deno.test("rejects auth_time older than 10 minutes", () => {
  const token = tokenWithClaims({ sub: userId, auth_time: now - 601 });
  if (hasRecentAuthentication(token, userId, now)) {
    throw new Error("Expected authentication older than 600 seconds to be rejected");
  }
});

Deno.test("accepts auth_time up to 60 seconds in the future for clock skew", () => {
  const token = tokenWithClaims({ sub: userId, auth_time: now + 60 });
  if (!hasRecentAuthentication(token, userId, now)) {
    throw new Error("Expected 60 seconds of future clock skew to be accepted");
  }
});

Deno.test("rejects auth_time more than 60 seconds in the future", () => {
  const token = tokenWithClaims({ sub: userId, auth_time: now + 61 });
  if (hasRecentAuthentication(token, userId, now)) {
    throw new Error("Expected excessive future clock skew to be rejected");
  }
});

Deno.test("accepts the latest supported interactive AMR timestamp when auth_time is absent", () => {
  const token = tokenWithClaims({
    sub: userId,
    amr: [
      { method: "refresh_token", timestamp: now },
      { method: "password", timestamp: now - 500 },
      { method: "otp", timestamp: now - 120 },
    ],
  });
  if (!hasRecentAuthentication(token, userId, now)) {
    throw new Error("Expected a recent supported interactive AMR method to be accepted");
  }
});

Deno.test("accepts supported OAuth, TOTP and SSO AMR methods", () => {
  for (const method of ["oauth", "totp", "sso/saml"]) {
    const token = tokenWithClaims({
      sub: userId,
      amr: [{ method, timestamp: now - 30 }],
    });
    if (!hasRecentAuthentication(token, userId, now)) {
      throw new Error(`Expected AMR method ${method} to be accepted`);
    }
  }
});

Deno.test("rejects unsupported AMR methods and ignores their timestamps", () => {
  const token = tokenWithClaims({
    sub: userId,
    amr: [
      { method: "refresh_token", timestamp: now },
      { method: "unknown", timestamp: now },
    ],
  });
  if (hasRecentAuthentication(token, userId, now)) {
    throw new Error("Refresh or unknown AMR methods must not count as interactive authentication");
  }
});

Deno.test("rejects an invalid explicit auth_time instead of falling back to AMR", () => {
  const token = tokenWithClaims({
    sub: userId,
    auth_time: "not-a-timestamp",
    amr: [{ method: "password", timestamp: now }],
  });
  if (hasRecentAuthentication(token, userId, now)) {
    throw new Error("An invalid explicit auth_time must not be bypassed with AMR");
  }
});

Deno.test("rejects a token for a different user", () => {
  const token = tokenWithClaims({ sub: "another-user", auth_time: now });
  if (hasRecentAuthentication(token, userId, now)) {
    throw new Error("Expected a subject mismatch to be rejected");
  }
});

Deno.test("rejects iat-only tokens because issuance is not authentication evidence", () => {
  const token = tokenWithClaims({ sub: userId, iat: now });
  if (hasRecentAuthentication(token, userId, now)) {
    throw new Error("Token issuance time must not count as recent authentication");
  }
});

Deno.test("rejects malformed tokens and invalid clock values", () => {
  if (hasRecentAuthentication("not-a-jwt", userId, now)) {
    throw new Error("Malformed token must be rejected");
  }
  const token = tokenWithClaims({ sub: userId, auth_time: now });
  if (hasRecentAuthentication(token, userId, Number.NaN)) {
    throw new Error("Invalid current time must be rejected");
  }
});
