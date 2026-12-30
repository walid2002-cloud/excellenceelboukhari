import { pageMonth } from "@/lib/billing-months";
import { requireRoles } from "@/lib/auth";
import { getLevels } from "@/lib/data";
import { formatMonth, monthInputValue, shiftMonth } from "@/lib/dates";
import { levelLabel, studentCode } from "@/lib/format";
import { MonthToolbar } from "@/components/toolbar";
import { MonthReview, type BilledRow, type CandidateRow } from "@/components/month-review";

type StudentRow = { id: string; first_name: string; last_name: string; status: string; level_id: string };
type EnrollmentRow = {
  id: string;
  student_id: string;
  start_month: string;
  end_month: string | null;
  monthly_amount_dh: number;
  plan: { name: string } | null;
};
type InstallmentRow = {
  id: string;
  student_id: string;
  enrollment_id: string;
  amount_due_dh: number;
  payments: { amount_dh: number; voided_at: string | null }[] | null;
};

export default async function MonthReviewPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase } = await requireRoles(["admin"]);
  const requested = (await searchParams).mois;
  // Par défaut : le mois précédent (c'est en général lui qu'on vérifie).
  const month = requested ? (await pageMonth(requested)) : shiftMonth((await pageMonth(undefined)), -1);
  const previous = shiftMonth(month, -1);
  const [levels, studentsRes, enrollmentsRes, installmentsRes] = await Promise.all([
    getLevels(supabase),
    supabase.from("students").select("id, first_name, last_name, status, level_id").in("status", ["active", "archived"]),
    supabase.from("enrollments").select("id, student_id, start_month, end_month, monthly_amount_dh, plan:plans(name)"),
    supabase
      .from("installments")
      .select("id, student_id, enrollment_id, amount_due_dh, payments(amount_dh, voided_at)")
      .eq("period_month", month),
  ]);
  const students = (studentsRes.data ?? []) as StudentRow[];
  const enrollments = (enrollmentsRes.data ?? []) as unknown as EnrollmentRow[];
  const installments = (installmentsRes.data ?? []) as InstallmentRow[];
  const levelById = new Map(levels.map((level) => [level.id, level]));
  const enrollmentById = new Map(enrollments.map((enrollment) => [enrollment.id, enrollment]));
  const enrollmentsByStudent = new Map<string, EnrollmentRow[]>();
  enrollments.forEach((enrollment) => {
    const list = enrollmentsByStudent.get(enrollment.student_id) ?? [];
    list.push(enrollment);
    enrollmentsByStudent.set(enrollment.student_id, list);
  });
  const installmentsByStudent = new Map<string, InstallmentRow[]>();
  installments.forEach((installment) => {
    const list = installmentsByStudent.get(installment.student_id) ?? [];
    list.push(installment);
    installmentsByStudent.set(installment.student_id, list);
  });

  const name = (student: StudentRow) => `${student.last_name} ${student.first_name}`.trim();
  const levelText = (student: StudentRow) => {
    const level = levelById.get(student.level_id);
    return level ? levelLabel(level.code) : "";
  };
  const code = (student: StudentRow) => studentCode(student.id, levelById.get(student.level_id)?.code);

  const billed: BilledRow[] = [];
  const candidates: CandidateRow[] = [];
  for (const student of students) {
    const own = installmentsByStudent.get(student.id);
    if (own && own.length > 0) {
      const due = own.reduce((sum, item) => sum + item.amount_due_dh, 0);
      const anyPayment = own.some((item) => (item.payments ?? []).length > 0);
      const paid = own.reduce(
        (sum, item) => sum + (item.payments ?? []).filter((p) => !p.voided_at).reduce((s, p) => s + p.amount_dh, 0),
        0,
      );
      const notFirst = own.some((item) => {
        const enrollment = enrollmentById.get(item.enrollment_id);
        return !enrollment || enrollment.start_month !== month || (enrollment.end_month !== null && enrollment.end_month <= month);
      });
      billed.push({
        studentId: student.id,
        code: code(student),
        name: name(student),
        level: levelText(student),
        archived: student.status === "archived",
        due,
        paid,
        canRemove: !anyPayment && !notFirst,
        reason: anyPayment ? "خلّص هاد الشهر" : notFirst ? "كان حتى الشهر اللي قبل" : null,
      });
    } else {
      const list = enrollmentsByStudent.get(student.id) ?? [];
      if (list.length === 0) continue;
      candidates.push({
        studentId: student.id,
        code: code(student),
        name: name(student),
        level: levelText(student),
        archived: student.status === "archived",
        enrollments: list.map((enrollment) => ({
          id: enrollment.id,
          label: enrollment.plan?.name ?? "المادة",
          amount: enrollment.monthly_amount_dh,
          suggested: enrollment.end_month === null || enrollment.end_month >= previous,
        })),
      });
    }
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "fr");
  billed.sort(byName);
  candidates.sort((a, b) => Number(b.archived) - Number(a.archived) || byName(a, b));

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">القراية</p>
          <h1>راجع شهر</h1>
          <p className="lead">
            مسح التلامذ اللي ما كانوش ف {formatMonth(month)}، وزيد اللي ناقصين.
          </p>
        </div>
      </div>
      <MonthToolbar month={month} />
      <MonthReview
        key={monthInputValue(month)}
        month={month}
        monthLabel={formatMonth(month)}
        billed={billed}
        candidates={candidates}
      />
    </>
  );
}
