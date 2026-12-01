export type WorkingPeriod = { start_time: string; end_time: string };
export type AppointmentInterval = { starts_at: string; ends_at: string | null };

function minutes(time: string) {
  const [hour, minute] = time.slice(0, 5).split(":").map(Number);
  return hour! * 60 + minute!;
}

function formatMinutes(value: number) {
  const safe = Math.min(1440, Math.max(0, value));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

/** Ajusta os limites dos turnos para a grade de cinco minutos sem alterar o valor salvo. */
export function normalizeWorkingPeriods(periods: WorkingPeriod[]): WorkingPeriod[] {
  return periods.map((period) => ({
    start_time: formatMinutes(Math.ceil(minutes(period.start_time) / 5) * 5),
    end_time: formatMinutes(Math.floor(minutes(period.end_time) / 5) * 5),
  }));
}

export function validateWorkingPeriods(periods: WorkingPeriod[]) {
  const sorted = [...periods].sort((a, b) => a.start_time.localeCompare(b.start_time));
  for (let index = 0; index < sorted.length; index += 1) {
    const current = sorted[index]!;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(current.start_time) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(current.end_time)) {
      return "Informe horários válidos para cada turno.";
    }
    if (current.start_time >= current.end_time) return "O encerramento precisa ser posterior ao início de cada turno.";
    if (index > 0 && sorted[index - 1]!.end_time > current.start_time) {
      return "Existem turnos sobrepostos. Ajuste os horários antes de salvar.";
    }
  }
  const effective = normalizeWorkingPeriods(sorted);
  if (effective.some((period) => period.start_time >= period.end_time)) {
    return "Este turno é curto demais para formar um intervalo de 5 minutos após o ajuste automático.";
  }
  return "";
}

export function fitsShiftWithBuffer(
  startTime: string,
  serviceDurationMinutes: number,
  periods: WorkingPeriod[],
  bufferMinutes = 5,
) {
  const start = minutes(startTime);
  const requiredEnd = start + serviceDurationMinutes + bufferMinutes;
  return normalizeWorkingPeriods(periods).some((period) => start >= minutes(period.start_time) && requiredEnd <= minutes(period.end_time));
}

export function hasRequiredAppointmentGap(
  candidateStart: number,
  candidateEnd: number,
  appointments: AppointmentInterval[],
  gapMinutes = 5,
) {
  const gap = gapMinutes * 60_000;
  return appointments.some((appointment) => {
    const existingStart = new Date(appointment.starts_at).getTime();
    const existingEnd = new Date(appointment.ends_at ?? appointment.starts_at).getTime();
    return existingStart < candidateEnd + gap && existingEnd + gap > candidateStart;
  });
}
