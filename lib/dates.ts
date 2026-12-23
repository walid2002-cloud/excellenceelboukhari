export function todayInCasablanca(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Date saisie (AAAA-MM-JJ) ramenée à aujourd'hui au Maroc si elle est vide, invalide ou dans le futur. */
export function pastOrToday(raw: unknown, today = todayInCasablanca()): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)) return today;
  return value > today ? today : value;
}

export function currentMonth(now = new Date()): string {
  return `${todayInCasablanca(now).slice(0, 7)}-01`;
}

export function parseMonth(value: string | undefined, now = new Date()): string {
  if (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return `${value}-01`;
  if (value && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(value)) return value;
  return currentMonth(now);
}

export function monthInputValue(month: string): string {
  return month.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthIndex - 1 + delta, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

export function monthEnd(month: string): string {
  const next = shiftMonth(month, 1);
  const [year, monthIndex, day] = next.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthIndex - 1, day - 1));
  return date.toISOString().slice(0, 10);
}

export function formatMonth(month: string, locale = "fr-MA"): string {
  const [year, monthIndex] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthIndex - 1, 1)));
}

export function formatDay(iso: string, locale = "fr-MA"): string {
  const [year, monthIndex, day] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthIndex - 1, day)));
}

/** Nombre de jours calendaires entre deux dates ISO (YYYY-MM-DD). */
export function daysBetween(fromIso: string, toIso: string): number {
  const from = Date.UTC(
    Number(fromIso.slice(0, 4)),
    Number(fromIso.slice(5, 7)) - 1,
    Number(fromIso.slice(8, 10)),
  );
  const to = Date.UTC(
    Number(toIso.slice(0, 4)),
    Number(toIso.slice(5, 7)) - 1,
    Number(toIso.slice(8, 10)),
  );
  return Math.round((to - from) / 86_400_000);
}

/** Après tant de jours de retard → à appeler (risque de quitter le centre). */
export const OVERDUE_CALL_AFTER_DAYS = 5;

export function formatTime(value: string): string {
  return value.slice(0, 5);
}

export const WEEKDAYS = [
  { value: 1, label: "Lundi" },
  { value: 2, label: "Mardi" },
  { value: 3, label: "Mercredi" },
  { value: 4, label: "Jeudi" },
  { value: 5, label: "Vendredi" },
  { value: 6, label: "Samedi" },
  { value: 7, label: "Dimanche" },
] as const;

export function weekdayLabel(value: number): string {
  return WEEKDAYS.find((day) => day.value === value)?.label ?? "";
}

/** La date affichée par l'admin est obligatoire : ne jamais déplacer silencieusement une charge. */
export function expenseDay(raw: unknown, today = todayInCasablanca()): string | null {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw > today) return null;
  const timestamp = Date.parse(raw + "T00:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === raw ? raw : null;
}
