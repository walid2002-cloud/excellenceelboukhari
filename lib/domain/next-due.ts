import { shiftMonth } from "@/lib/dates";
import { dueDayOf } from "@/lib/domain/pay-kind";
import type { MonthBalance, MonthEnrollment } from "@/lib/domain/pay-status";

export type NextDue = { date: string; month: string };

/** Quand un élève doit revenir payer : le premier mois pas soldé, sinon le mois après le dernier payé. */
export function nextDue(months: { month: string; balance: MonthBalance }[], enrollments: MonthEnrollment[], dueDay: number): NextDue | null {
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  const open = sorted.find((row) => row.balance.remaining > 0 && row.balance.dueDate);
  if (open) return { date: open.balance.dueDate!, month: open.month };
  const last = sorted.at(-1)?.month;
  if (!last) return null;
  const month = shiftMonth(last, 1);
  return enrollments.some((row) => !row.end_month || row.end_month >= month) ? { date: dueDayOf(month, dueDay), month } : null;
}
