import type { BoardStudent } from "@/lib/data";
import type { PayCard } from "@/components/pay-cards";
import { currentMonth, formatDay, formatMonth } from "@/lib/dates";
import { studentCode } from "@/lib/format";

/** Prépare une ligne du tableau de paiement pour l'écran. */
export function toPayCard(row: BoardStudent, mode: "paid" | "follow"): PayCard {
  const old = row.lateMonths.length > 1 || (row.lateMonths[0] ?? currentMonth()) !== currentMonth();
  return {
    id: row.id,
    code: studentCode(row.id, row.levelCode),
    name: row.name,
    levelCode: row.levelCode,
    photo: row.hasPhoto ? `/api/photos/${row.id}?size=thumb&v=${encodeURIComponent(row.photoPath ?? "1")}` : null,
    subjects: row.subjects.join(" + "),
    pack: row.pack,
    amount: mode === "paid" ? row.balance.paid : row.remaining,
    reduction: row.reduction,
    unsaved: row.balance.discount > 0,
    payments: row.payments.map((payment) => ({ id: payment.id, receipt: payment.receipt, day: formatDay(payment.paidOn) })),
    daysLate: row.daysLate,
    months: mode === "follow" && old ? row.lateMonths.map((month) => formatMonth(month)).join(" + ") : "",
    phone: row.parentPhone || row.studentPhone,
    studentPhone: row.studentPhone,
    notes: row.notes,
    twin: row.twinId ? { id: row.twinId, code: studentCode(row.twinId, row.levelCode) } : null,
  };
}
