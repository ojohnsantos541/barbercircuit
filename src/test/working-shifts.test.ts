import { describe, expect, it } from "vitest";
import { fitsShiftWithBuffer, hasRequiredAppointmentGap, normalizeWorkingPeriods, validateWorkingPeriods } from "@/lib/working-shifts";

describe("escala de trabalho", () => {
  it("aceita turnos personalizados separados por pausa", () => {
    const periods = [
      { start_time: "09:10", end_time: "12:05" },
      { start_time: "13:00", end_time: "19:20" },
    ];
    expect(validateWorkingPeriods(periods)).toBe("");
    expect(fitsShiftWithBuffer("11:20", 40, periods)).toBe(true);
    expect(fitsShiftWithBuffer("12:00", 30, periods)).toBe(false);
    expect(fitsShiftWithBuffer("18:35", 40, periods)).toBe(true);
    expect(fitsShiftWithBuffer("18:40", 40, periods)).toBe(false);
  });

  it("recusa turnos sobrepostos e horários invertidos", () => {
    expect(validateWorkingPeriods([
      { start_time: "09:00", end_time: "13:00" },
      { start_time: "12:30", end_time: "18:00" },
    ])).toContain("sobrepostos");
    expect(validateWorkingPeriods([{ start_time: "14:00", end_time: "12:00" }])).toContain("posterior");
  });

  it("permite turnos encostados sem criar sobreposição", () => {
    expect(validateWorkingPeriods([
      { start_time: "08:00", end_time: "12:00" },
      { start_time: "12:00", end_time: "18:00" },
    ])).toBe("");
  });
});

describe("intervalo obrigatório entre atendimentos", () => {
  const appointment = [{ starts_at: "2026-12-01T12:00:00.000Z", ends_at: "2026-12-01T12:30:00.000Z" }];
  const at = (time: string) => new Date(`2026-12-01T${time}:00.000Z`).getTime();

  it("exige cinco minutos depois do atendimento anterior", () => {
    expect(hasRequiredAppointmentGap(at("12:30"), at("13:00"), appointment)).toBe(true);
    expect(hasRequiredAppointmentGap(at("12:35"), at("13:05"), appointment)).toBe(false);
  });

  it("exige cinco minutos antes do próximo atendimento", () => {
    const next = [{ starts_at: "2026-12-01T13:00:00.000Z", ends_at: "2026-12-01T13:30:00.000Z" }];
    expect(hasRequiredAppointmentGap(at("12:25"), at("12:55"), next)).toBe(false);
    expect(hasRequiredAppointmentGap(at("12:26"), at("12:56"), next)).toBe(true);
    expect(hasRequiredAppointmentGap(at("12:25"), at("12:55"), [])).toBe(false);
  });
});

describe("arredondamento interno da disponibilidade", () => {
  it("arredonda início para cima e encerramento para baixo sem alterar o horário original", () => {
    const original = [{ start_time: "15:34", end_time: "18:37" }];
    expect(normalizeWorkingPeriods(original)).toEqual([{ start_time: "15:35", end_time: "18:35" }]);
    expect(original).toEqual([{ start_time: "15:34", end_time: "18:37" }]);
    expect(validateWorkingPeriods(original)).toBe("");
  });

  it("não libera um turno que desaparece após o arredondamento", () => {
    expect(validateWorkingPeriods([{ start_time: "15:34", end_time: "15:38" }])).toContain("curto demais");
  });

  it("considera os limites ajustados ao verificar se o serviço cabe no turno", () => {
    const periods = [{ start_time: "15:34", end_time: "18:37" }];
    expect(fitsShiftWithBuffer("15:35", 30, periods)).toBe(true);
    expect(fitsShiftWithBuffer("15:30", 30, periods)).toBe(false);
    expect(fitsShiftWithBuffer("18:00", 35, periods)).toBe(false);
  });
});
