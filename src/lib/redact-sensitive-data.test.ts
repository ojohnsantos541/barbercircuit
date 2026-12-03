import { describe, expect, it } from "vitest";
import { redactSensitiveText } from "./redact-sensitive-data";

describe("redactSensitiveText", () => {
  it("redacts JWTs and Supabase secret keys", () => {
    const input =
      "token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature " +
      "sb_secret_test-secret-value sb_publishable_test-public-value";

    const result = redactSensitiveText(input);

    expect(result).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(result).not.toContain("sb_secret_test-secret-value");
    expect(result).not.toContain("sb_publishable_test-public-value");
    expect(result).toContain("[JWT REDACTED]");
    expect(result).toContain("[SUPABASE KEY REDACTED]");
  });

  it("redacts bearer authorization headers and token fields", () => {
    const input =
      'Authorization: Bearer private-token access_token="access-value" api_key=private-key';

    const result = redactSensitiveText(input);

    expect(result).not.toContain("private-token");
    expect(result).not.toContain("access-value");
    expect(result).not.toContain("private-key");
    expect(result).toContain("[REDACTED]");
  });

  it("preserves ordinary diagnostic text", () => {
    expect(redactSensitiveText("Erro ao carregar agenda: status 500")).toBe(
      "Erro ao carregar agenda: status 500",
    );
  });
});
