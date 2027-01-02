const DEFAULT_TIMEZONE = "America/Sao_Paulo";

export function zonedInstant(date: string, time: string, timezone = DEFAULT_TIMEZONE) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) throw new Error("Data ou horário inválido.");
  const target = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  let guess = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
    const represented = Date.UTC(values["year"]!, values["month"]! - 1, values["day"]!, values["hour"]!, values["minute"]!, values["second"]!);
    const delta = target - represented;
    guess += delta;
    if (delta === 0) break;
  }
  const result = new Date(guess);
  const check = zonedParts(result.toISOString(), timezone);
  if (check.date !== date || check.time !== time) throw new Error("Este horário local não existe neste fuso horário.");
  return result.toISOString();
}

export function zonedParts(iso: string, timezone = DEFAULT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { date: `${values["year"]}-${values["month"]}-${values["day"]}`, time: `${values["hour"]}:${values["minute"]}` };
}

export function zonedDate(iso: string, timezone = DEFAULT_TIMEZONE) {
  return zonedParts(iso, timezone).date;
}

export function addLocalDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

// Backward-compatible aliases; callers can migrate incrementally by supplying the shop timezone.
export const spInstant = (date: string, time: string, timezone = DEFAULT_TIMEZONE) => zonedInstant(date, time, timezone);
export const spParts = (iso: string, timezone = DEFAULT_TIMEZONE) => zonedParts(iso, timezone);

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  return new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);
}
