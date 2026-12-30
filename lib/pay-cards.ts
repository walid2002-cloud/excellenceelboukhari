import type { BoardStudent } from "@/lib/data";
import type { PayCard } from "@/components/pay-cards";
import { PAY_KINDS, readPayNote } from "@/lib/domain/pay-kind";
import { formatDay, formatMonth } from "@/lib/dates";
import { studentCode } from "@/lib/format";

/**
 * Le centre a vérifié lui-même le paiement de chaque élève en prenant sa photo, jusqu'à ce mois.
 * Les mois d'après, la photo est déjà là et ne prouve plus rien.
 */
const PHOTO_CHECKED_UNTIL = "2026-12-01";

/** Prépare une ligne du tableau de paiement pour l'écran. */
const kindLabel = (note: string | null) => {
  const kind = readPayNote(note)?.kind;
  return kind && kind !== "mois" ? PAY_KINDS.find((item) => item.value === kind)!.label : null;
};

export function toPayCard(row: BoardStudent, mode: "paid" | "follow", month: string): PayCard {
  const old = row.lateMonths.length > 1 || (row.lateMonths[0] ?? month) !== month;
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
    payments: row.payments.map((payment) => ({ id: payment.id, receipt: payment.receipt, day: formatDay(payment.paidOn), kind: kindLabel(payment.kind) })),
    monthly: row.monthly,
    bills: row.bills,
    next: row.next,
    daysLate: row.daysLate,
    lateMonths: row.lateMonths,
    months: mode === "follow" && old ? row.lateMonths.map((month) => formatMonth(month)).join(" + ") : "",
    photoPaid: row.hasPhoto && row.lateMonths.length > 0 && row.lateMonths.every((month) => month <= PHOTO_CHECKED_UNTIL),
    samePhone: row.samePhone,
    phone: row.parentPhone || row.studentPhone,
    studentPhone: row.studentPhone,
    notes: row.notes,
    twin: row.twinId ? { id: row.twinId, code: studentCode(row.twinId, row.levelCode) } : null,
  };
}
