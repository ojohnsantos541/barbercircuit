import { describe, expect, it } from "vitest";
import { hasRecentAuthentication } from "../../supabase/functions/execute-account-deletion/auth-recency";

const now = 1_800_000_000;
const userId = "test-user";
const token = (claims: Record<string, unknown>) => `test.${btoa(JSON.stringify({ sub: userId, ...claims }))}.test`;

describe("autenticação recente para exclusão (somente lógica local)", () => {
  it("aceita login Supabase por senha sem auth_time dentro de 10 minutos", () => {
    expect(hasRecentAuthentication(token({ amr: [{ method: "password", timestamp: now - 600 }] }), userId, now)).toBe(true);
  });
  it("bloqueia login com mais de 10 minutos mesmo com token recém-renovado", () => {
    expect(hasRecentAuthentication(token({ iat: now, amr: [{ method: "password", timestamp: now - 601 }] }), userId, now)).toBe(false);
  });
  it("aceita nova autenticação Google com horário recente", () => {
    expect(hasRecentAuthentication(token({ amr: [{ method: "oauth", timestamp: now }] }), userId, now)).toBe(true);
  });
  it("não considera token_refresh uma reautenticação", () => {
    expect(hasRecentAuthentication(token({ amr: [{ method: "password", timestamp: now - 720 }, { method: "token_refresh", timestamp: now }] }), userId, now)).toBe(false);
  });
  it("não aceita iat ou issued_at sem comprovação de login", () => {
    expect(hasRecentAuthentication(token({ iat: now, issued_at: now }), userId, now)).toBe(false);
  });
  it("preserva o limite de auth_time explícito", () => {
    expect(hasRecentAuthentication(token({ auth_time: now - 600 }), userId, now)).toBe(true);
    expect(hasRecentAuthentication(token({ auth_time: now - 601, amr: [{ method: "password", timestamp: now }] }), userId, now)).toBe(false);
  });
  it("rejeita usuário diferente do validado pelo Supabase", () => {
    expect(hasRecentAuthentication(token({ auth_time: now }), "other-user", now)).toBe(false);
  });
  it("rejeita token malformado e campos inválidos", () => {
    expect(hasRecentAuthentication("invalid", userId, now)).toBe(false);
    expect(hasRecentAuthentication(token({ auth_time: "1800000000" }), userId, now)).toBe(false);
    expect(hasRecentAuthentication(token({ auth_time: null, amr: [{ method: "password", timestamp: now }] }), userId, now)).toBe(false);
    expect(hasRecentAuthentication(token({ amr: [{ method: "password", timestamp: "1800000000" }] }), userId, now)).toBe(false);
  });
  it("rejeita horário futuro além da tolerância existente de 60 segundos", () => {
    expect(hasRecentAuthentication(token({ amr: [{ method: "password", timestamp: now + 61 }] }), userId, now)).toBe(false);
  });
});