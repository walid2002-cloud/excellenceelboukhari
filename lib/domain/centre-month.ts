import { latest, readRecord } from "./centres";

/** Les mois d'un autre centre : « m » = paiement (« p125 » avec pack, « s140 » sans pack, « - » annulé), « a » = absence (« 30-1 », « 30-0 » annulée). */
export type Paid = { id: string; pack: boolean; amount: number; at: number };
export type CentreMonth = { paid: Paid[]; absences: { id: string; days: number[] }[] };
/** « pack » à 0 : ce centre n'a qu'un seul prix. */
export type Prices = { pack: number; solo: number; /** Ce centre ne parle jamais de PACK. */ single?: boolean };
export const isSingle = (prices: Prices): boolean => prices.single === true || (prices.pack === 0 && prices.solo > 0);
/** Errahma et Sidi Moumen : un seul prix, le mot PACK n'y apparaît nulle part. */
export const withoutPack = (name: string): boolean => /\b(er)?rahma\b|الرحم[ةه]|sidi.?moumen|سيدي.?مومن/i.test(name);
export const MAX_PRICE = 9999;

export const encodePaid = (paid: { pack: boolean; amount: number } | null): string => (paid ? `${paid.pack ? "p" : "s"}${paid.amount}` : "-");
export const encodeAbsence = (day: string, absent: boolean): string => `${day.slice(8)}-${absent ? 1 : 0}`;
export const encodePrices = (prices: Prices): string => `${prices.pack}-${prices.solo}`;

export function readPrices(value?: string): Prices | null {
  const match = /^(\d{1,4})-(\d{1,4})$/.exec(value ?? "");
  return match ? { pack: Number(match[1]), solo: Number(match[2]) } : null;
}

export function toMonth(files: string[]): CentreMonth {
  const paid: Paid[] = [];
  for (const [id, own] of latest(files)) {
    const match = /^([ps])(\d{1,4})$/.exec(own.m?.value ?? "");
    if (match) paid.push({ id, pack: match[1] === "p", amount: Number(match[2]), at: own.m!.at });
  }
  // Pour chaque élève et chaque jour, la dernière réponse compte.
  const days = new Map<string, Map<number, { file: string; absent: boolean }>>();
  for (const file of files) {
    const record = readRecord(file);
    const match = record?.kind === "a" ? /^(\d\d)-([01])$/.exec(record.value) : null;
    if (!record || !match) continue;
    const own = days.get(record.id) ?? new Map();
    const known = own.get(Number(match[1]));
    if (!known || file > known.file) own.set(Number(match[1]), { file, absent: match[2] === "1" });
    days.set(record.id, own);
  }
  const absences = [...days].map(([id, own]) => ({ id, days: [...own].filter(([, day]) => day.absent).map(([day]) => day).sort((a, b) => a - b) })).filter((row) => row.days.length > 0);
  return { paid, absences };
}

/** Ce que rapporte le mois. Un paiement noté avant que le prix soit connu prend le prix du centre. */
export function monthMoney(month: CentreMonth, prices: Prices): { total: number; pack: number; solo: number } {
  const amount = (paid: Paid) => paid.amount || (paid.pack ? prices.pack || prices.solo : prices.solo);
  return { total: month.paid.reduce((sum, paid) => sum + amount(paid), 0), pack: month.paid.filter((paid) => paid.pack).length, solo: month.paid.filter((paid) => !paid.pack).length };
}

const monthName = new Intl.DateTimeFormat("ar-MA", { month: "long", timeZone: "UTC" });
/** « شهر 12 · دجنبر 2026 » */
export function monthLabel(month: string): string {
  const date = new Date(`${month}-01T12:00:00Z`);
  return `شهر ${date.getUTCMonth() + 1} · ${monthName.format(date)} ${month.slice(0, 4)}`;
}

export type CentreStats = { students: number; paid: number; unpaid: number; money: number; /** Des élèves ont payé mais le prix n'est pas écrit. */ noPrice: boolean };
/** Les chiffres d'un centre pour un mois. L'argent compte aussi les élèves retirés depuis ; le nombre de payés, seulement ceux de la liste. */
export function centreStats(studentIds: string[], month: CentreMonth, prices: Prices): CentreStats {
  const payers = new Set(month.paid.map((row) => row.id));
  const paid = studentIds.filter((id) => payers.has(id)).length;
  return { students: studentIds.length, paid, unpaid: studentIds.length - paid, money: monthMoney(month, prices).total, noPrice: !prices.solo && month.paid.some((row) => row.amount === 0) };
}

const FIRST_MONTH = "2026-01";
/** « 2026-12 », pas plus loin que le mois prochain. */
export function isMonth(value: unknown, today: string): value is string {
  if (typeof value !== "string" || !/^20\d\d-(0[1-9]|1[0-2])$/.test(value) || value < FIRST_MONTH) return false;
  return value <= moveMonth(today.slice(0, 7), 1);
}
/** Un vrai jour, pas dans le futur. */
export function isDay(value: unknown, today: string): value is string {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value) || value > today || value < `${FIRST_MONTH}-01`) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function moveMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}
export function moveDay(day: string, by: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

/** Une liste donnée dans un lien : le centre, ses élèves, et le mois déjà payé. */
export type CentreList = { name: string; names: string[]; option: string | null; month: string | null; price: number };
export function readList(code: string): CentreList | null {
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (letter) => letter.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof data?.n !== "string" || !Array.isArray(data.l) || data.l.length === 0 || !data.l.every((name: unknown) => typeof name === "string")) return null;
    return { name: data.n, names: data.l, option: typeof data.o === "string" ? data.o : null, month: typeof data.m === "string" ? data.m : null, price: Number(data.p) || 0 };
  } catch {
    return null;
  }
}
