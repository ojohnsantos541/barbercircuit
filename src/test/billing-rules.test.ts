import { describe, expect, it } from "vitest";
import { billingAccess, billingPlans, coverageUntil, safeAsaasUrl } from "@/lib/billing-rules";

describe("planos BarberCircuit", () => {
  it("mantém os preços e ciclos aprovados", () => {
    expect(billingPlans.monthly).toMatchObject({ cents: 5990, cycle: "MONTHLY", months: 1 });
    expect(billingPlans.yearly).toMatchObject({ cents: 59900, cycle: "YEARLY", months: 12 });
  });

  it("calcula a cobertura mensal e anual respeitando o último dia do mês", () => {
    expect(coverageUntil("2026-01-31", "monthly")).toBe("2026-02-28T03:00:00.000Z");
    expect(coverageUntil("2024-01-31", "monthly")).toBe("2024-02-29T03:00:00.000Z");
    expect(coverageUntil("2026-03-31", "yearly")).toBe("2027-03-31T03:00:00.000Z");
  });

  it("prioriza cortesia válida, pagamento e trial", () => {
    const now = Date.parse("2026-12-06T12:00:00.000Z");
    const base = {
      courtesy: false,
      courtesy_until: null,
      paid_until: null,
      trial_ends_at: "2026-12-20T12:00:00.000Z",
      status: "trial",
    };
    expect(billingAccess(base, now)).toBe("trial");
    expect(billingAccess({ ...base, paid_until: "2026-12-30T12:00:00.000Z" }, now)).toBe("paid");
    expect(billingAccess({ ...base, courtesy: true }, now)).toBe("courtesy");
    expect(billingAccess({ ...base, courtesy: true, status: "disputed" }, now)).toBe("courtesy");
    expect(billingAccess({ ...base, courtesy: true, courtesy_until: "2026-12-05T12:00:00.000Z" }, now)).toBe("trial");
  });

  it("bloqueia acesso expirado ou em disputa, mesmo com cobertura futura", () => {
    const now = Date.parse("2026-12-06T12:00:00.000Z");
    const expired = {
      courtesy: false,
      courtesy_until: null,
      paid_until: null,
      trial_ends_at: "2026-12-05T12:00:00.000Z",
      status: "expired",
    };
    expect(billingAccess(expired, now)).toBe("expired");
    expect(billingAccess({ ...expired, status: "disputed", paid_until: "2027-01-01T00:00:00.000Z" }, now)).toBe("expired");
  });

  it("aceita somente links HTTPS oficiais do Asaas", () => {
    expect(safeAsaasUrl("https://sandbox.asaas.com/i/123")).toBe("https://sandbox.asaas.com/i/123");
    expect(safeAsaasUrl("http://asaas.com/i/123")).toBeNull();
    expect(safeAsaasUrl("https://asaas.example.com/i/123")).toBeNull();
  });
});
