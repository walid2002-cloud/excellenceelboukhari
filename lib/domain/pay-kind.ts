import { monthEnd, shiftMonth } from "@/lib/dates";

/** Ce que l'administrateur choisit à chaque paiement. Le site ne décide rien tout seul. */
export type PayKind = "mois" | "demi" | "dix" | "semaine" | "avance";

export const PAY_KINDS: { value: PayKind; label: string; days: number | null }[] = [
  { value: "mois", label: "Mois", days: null },
  { value: "demi", label: "½ mois", days: 15 },
  { value: "dix", label: "10 jours", days: 10 },
  { value: "semaine", label: "Semaine", days: 7 },
  { value: "avance", label: "Avance", days: null },
];

/** Ce qu'on propose à l'écran. Il n'y a pas de demi-mois au centre ; « ½ mois » reste seulement lisible sur un ancien paiement. */
export const PAY_CHOICES = PAY_KINDS.filter((kind) => kind.value !== "demi");

export const isPayKind = (value: unknown): value is PayKind => PAY_CHOICES.some((kind) => kind.value === value);

const REST = " + reste";
const NOTE = /^(Mois|½ mois|10 jours|Semaine|Avance)( \+ reste)?(?: · |$)/;

/** Le type est gardé dans la note du paiement ; « + reste » : le mois n'est pas fini de payer. */
export function payNote(kind: PayKind, keepsRest: boolean, free = ""): string {
  const label = PAY_KINDS.find((item) => item.value === kind)!.label;
  const text = free.trim();
  return `${label}${keepsRest ? REST : ""}${text ? ` · ${text}` : ""}`;
}

export function readPayNote(notes: string | null | undefined): { kind: PayKind; settles: boolean } | null {
  const hit = NOTE.exec(notes ?? "");
  if (!hit) return null;
  const kind = PAY_KINDS.find((item) => item.label === hit[1])!.value;
  return { kind, settles: !hit[2] };
}

/** Le même paiement, mais le mois n'est plus soldé (une matière a été ajoutée après). */
export function withRest(notes: string | null | undefined): string {
  const text = notes ?? "";
  const hit = NOTE.exec(text);
  if (!hit) return payNote("avance", true, text);
  return hit[2] ? text : `${hit[1]}${REST}${text.slice(hit[1].length)}`;
}

/** Jour de paiement habituel d'un mois. */
export const dueDayOf = (month: string, dueDay: number): string => `${month.slice(0, 8)}${String(dueDay).padStart(2, "0")}`;

const addDays = (day: string, count: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + count)).toISOString().slice(0, 10);
};

/** Quand il revient payer, si l'administrateur ne change rien : dans le même mois s'il reste des jours, sinon le mois d'après. */
export function defaultNextDue(input: { kind: PayKind; month: string; paidOn: string; dueDay: number }): string {
  const next = dueDayOf(shiftMonth(input.month, 1), input.dueDay);
  const days = PAY_KINDS.find((item) => item.value === input.kind)!.days ?? (input.kind === "avance" ? 7 : null);
  if (days === null) return next;
  const from = input.paidOn < input.month ? input.month : input.paidOn;
  const candidate = addDays(from, days);
  return candidate <= monthEnd(input.month) ? candidate : input.kind === "avance" ? candidate : next;
}

/** Il reste quelque chose à payer sur ce mois : toujours pour une avance, sinon quand il revient dans le même mois. */
export const keepsRest = (kind: PayKind, month: string, nextDue: string): boolean =>
  kind === "avance" || (kind !== "mois" && nextDue <= monthEnd(month));

/** Montant proposé. Rien n'est inventé pour 10 jours, semaine et avance : l'administrateur l'écrit. */
export const proposedAmount = (kind: PayKind, price: number): number | null =>
  kind === "mois" ? price : kind === "demi" ? Math.max(1, Math.round(price / 2)) : null;
