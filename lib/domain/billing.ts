export type InstallmentStatus = "paid" | "partial" | "pending" | "overdue";

export type SharePolicy =
  | "on_enrollment"
  | "on_any_payment"
  | "on_full_payment"
  | "prorata";

export function installmentBalance(input: {
  amountDue: number;
  amountPaid: number;
  dueDate: string;
  today: string;
}): { status: InstallmentStatus; remaining: number; paid: number; overpayment: number } {
  const paid = Math.max(0, input.amountPaid);
  const remaining = Math.max(0, input.amountDue - paid);
  const overpayment = Math.max(0, paid - input.amountDue);
  if (remaining <= 0) return { status: "paid", remaining: 0, paid, overpayment };
  if (input.today > input.dueDate) return { status: "overdue", remaining, paid, overpayment: 0 };
  if (paid > 0) return { status: "partial", remaining, paid, overpayment: 0 };
  return { status: "pending", remaining, paid, overpayment: 0 };
}

export function payableShare(
  ruleAmount: number,
  amountDue: number,
  amountPaid: number,
  policy: SharePolicy,
): number {
  if (ruleAmount <= 0) return 0;
  if (policy === "on_enrollment") return ruleAmount;
  if (policy === "on_any_payment") return amountPaid > 0 ? ruleAmount : 0;
  if (policy === "on_full_payment") {
    return amountDue > 0 && amountPaid >= amountDue ? ruleAmount : 0;
  }
  if (amountDue <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, amountPaid) / amountDue);
  return Math.round(ruleAmount * ratio);
}

export type ShareSubject = { code: string; name: string };

export type ShareEnrollment = {
  enrollmentId: string;
  studentId: string;
  studentName: string;
  levelCode: string;
  planName: string;
  subjects: ShareSubject[];
  amountDue: number;
  amountPaid: number;
};

export type ShareAssignment = {
  studentId: string;
  subjectCode: string;
  teacherId: string;
  teacherName: string;
  groupId: string;
  groupName: string;
};

export type ShareRule = {
  levelCode: string;
  subjectCode: string;
  amount: number | null;
  configured: boolean;
};

export type ShareLine = {
  teacherId: string | null;
  teacherName: string;
  studentId: string;
  studentName: string;
  groupId: string | null;
  groupName: string | null;
  subjectCode: string;
  subjectName: string;
  levelCode: string;
  planName: string;
  calculated: number;
  payable: number;
  /** Échéance du mois de la formule (pas seulement de cette matière). */
  amountDue: number;
  amountPaid: number;
  missingRule: boolean;
  unassigned: boolean;
};

export function computeTeacherShares(
  enrollments: ShareEnrollment[],
  assignments: ShareAssignment[],
  rules: ShareRule[],
  policy: SharePolicy,
): ShareLine[] {
  const lines: ShareLine[] = [];
  for (const enrollment of enrollments) {
    for (const subject of enrollment.subjects) {
      const rule = rules.find(
        (item) => item.levelCode === enrollment.levelCode && item.subjectCode === subject.code,
      );
      const matches = assignments.filter(
        (item) => item.studentId === enrollment.studentId && item.subjectCode === subject.code,
      );
      const assignment = matches[0];
      const missingRule = !rule || !rule.configured || rule.amount == null;
      const calculated = missingRule ? 0 : rule.amount ?? 0;
      lines.push({
        teacherId: assignment?.teacherId ?? null,
        teacherName: assignment?.teacherName ?? "Non affecté",
        studentId: enrollment.studentId,
        studentName: enrollment.studentName,
        groupId: assignment?.groupId ?? null,
        groupName: assignment?.groupName ?? null,
        subjectCode: subject.code,
        subjectName: subject.name,
        levelCode: enrollment.levelCode,
        planName: enrollment.planName,
        calculated,
        payable: missingRule
          ? 0
          : payableShare(calculated, enrollment.amountDue, enrollment.amountPaid, policy),
        amountDue: enrollment.amountDue,
        amountPaid: enrollment.amountPaid,
        missingRule,
        unassigned: !assignment,
      });
    }
  }
  return lines;
}

export function amountForNewInstallment(input: {
  existingAmount: number | null;
  enrollmentSnapshot: number;
  catalogPrice: number;
}): number {
  if (input.existingAmount != null) return input.existingAmount;
  return input.enrollmentSnapshot;
}

export function formatReceiptNumber(year: number, value: number): string {
  return `REC-${year}-${String(value).padStart(5, "0")}`;
}

export function resolvePaymentAttempt<T extends { idempotencyKey: string }>(
  existing: T | null,
  key: string,
): { kind: "replay"; payment: T } | { kind: "create" } {
  if (existing && existing.idempotencyKey === key) return { kind: "replay", payment: existing };
  return { kind: "create" };
}

export const SHARE_POLICY_LABELS: Record<SharePolicy, string> = {
  on_enrollment: "Dès l'inscription, même si le mois est impayé",
  on_any_payment: "Dès le premier versement, même partiel",
  on_full_payment: "Quand l'échéance est soldée",
  prorata: "Au prorata du montant encaissé",
};
