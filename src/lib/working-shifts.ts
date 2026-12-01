export type WorkingPeriod = { start_time: string; end_time: string };
export type AppointmentInterval = { starts_at: string; ends_at: string | null };

function minutes(time: string) {
  const [hour, minute] = time.slice(0, 5).split(":").map(Number);
  return hour! * 60 + minute!;
}

export function validateWorkingPeriods(periods: WorkingPeriod[]) {
  const sorted = [...periods].sort((a, b) => a.start_time.localeCompare(b.start_time));
  for (let index = 0; index < sorted.length; index += 1) {
    const current = sorted[index]!;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(current.start_time) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(current.end_time)) {
      return "Informe horários válidos para cada turno.";
    }
    if (minutes(current.start_time) % 5 !== 0 || minutes(current.end_time) % 5 !== 0) {
      return "Os horários dos turnos devem respeitar intervalos de 5 minutos (ex.: 09:00, 09:05, 09:10).";
    }
    if (current.start_time >= current.end_time) return "O encerramento precisa ser posterior ao início de cada turno.";
    if (index > 0 && sorted[index - 1]!.end_time > current.start_time) {
      return "Existem turnos sobrepostos. Ajuste os horários antes de salvar.";
    }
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
  return periods.some((period) => start >= minutes(period.start_time) && requiredEnd <= minutes(period.end_time));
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
