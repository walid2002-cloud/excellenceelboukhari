import { daysBetween, shiftMonth } from "@/lib/dates";
import { dueDayOf } from "@/lib/domain/pay-kind";
import type { MonthBalance, MonthEnrollment } from "@/lib/domain/pay-status";

export type NextDue = { date: string; month: string; /** Jour de paiement habituel du centre. */ dueDay: number };

/** Quand un élève doit revenir payer : le premier mois pas soldé, sinon le mois après le dernier payé. */
export function nextDue(months: { month: string; balance: MonthBalance }[], enrollments: MonthEnrollment[], dueDay: number): NextDue | null {
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  const open = sorted.find((row) => row.balance.remaining > 0 && row.balance.dueDate);
  if (open) return { date: open.balance.dueDate!, month: open.month, dueDay };
  const last = sorted.at(-1)?.month;
  if (!last) return null;
  const month = shiftMonth(last, 1);
  return enrollments.some((row) => !row.end_month || row.end_month >= month) ? { date: dueDayOf(month, dueDay), month, dueDay } : null;
}

export type PayState = { tone: "late" | "soon" | "ok"; days: number };

/** L'état affiché devant chaque élève : en retard, bientôt (7 jours ou moins), ou tranquille. */
export function payState(date: string, today: string): PayState {
  if (date < today) return { tone: "late", days: daysBetween(date, today) };
  const days = daysBetween(today, date);
  return { tone: days <= 7 ? "soon" : "ok", days };
}

/** Les deux mois proposés pour revenir payer : jamais une date déjà passée. */
export function nextPayMonths(next: NextDue, today: string): string[] {
  let first = next.month;
  while (dueDayOf(first, next.dueDay) <= today) first = shiftMonth(first, 1);
  return [first, shiftMonth(first, 1)];
}

export const daysInDarija = (count: number) => (count === 1 ? "نهار" : count === 2 ? "يوماين" : count <= 10 ? `${count} أيام` : `${count} يوم`);
