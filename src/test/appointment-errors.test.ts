import { describe, expect, it } from "vitest";
import { appointmentWriteError } from "@/lib/appointment-errors";

describe("falhas de gravação de agendamento", () => {
  it("distingue conflito concorrente de falha genérica", () => {
    const fallback = "Falha ao gravar";
    expect(appointmentWriteError({ code: "23P01" }, fallback).message).not.toBe(fallback);
  });
  it("preserva o motivo de uma validação rejeitada", () => {
    expect(appointmentWriteError({ code: "23514", message: "Atendimento futuro" }, "Falha").message).toBe("Atendimento futuro");
  });
  it("não expõe detalhes de erros desconhecidos", () => {
    expect(appointmentWriteError({ code: "XX000", message: "database internals" }, "Falha ao gravar").message).toBe("Falha ao gravar");
  });
});