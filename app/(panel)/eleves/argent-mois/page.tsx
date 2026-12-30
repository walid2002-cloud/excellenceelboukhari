import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { MonthChoiceReview } from "@/components/month-choice-review";
import { requireRoles } from "@/lib/auth";
import { getMonthReview, getTeacherReport, monthIncome } from "@/lib/data";
import { shiftMonth } from "@/lib/dates";
import { FIRST_MANAGED_MONTH } from "@/lib/domain/money-month";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "فلوس آخر الشهر" };

/** L'administrateur dit sur quel mois compte l'argent de ceux qui sont entrés à la fin du mois. */
export default async function MonthChoicePage() {
  await requireRoles(["admin"]);
  const admin = createAdminClient();
  const from = FIRST_MANAGED_MONTH;
  const to = shiftMonth(from, 1);
  const rows = await getMonthReview(admin);
  if (rows.length === 0) {
    return (
      <div className="empty-hero">
        <CheckCircle2 size={44} aria-hidden="true" />
        <h2>كلشي مأكّد</h2>
        <p>ما بقى حتى تلميذ خاصك تختار ليه الشهر.</p>
        <Link href="/" className="btn-blue">رجع للرئيسية</Link>
      </div>
    );
  }
  const [income, nextIncome, report, nextReport] = await Promise.all([
    monthIncome(admin, from), monthIncome(admin, to),
    getTeacherReport(admin, from, undefined, "students"), getTeacherReport(admin, to, undefined, "students"),
  ]);
  const teachers = new Map<string, { name: string; before: number; next: number; byStudent: Record<string, number> }>();
  const teacher = (id: string, name: string) => {
    const known = teachers.get(id) ?? { name, before: 0, next: 0, byStudent: {} };
    teachers.set(id, known);
    return known;
  };
  report.lines.forEach((line) => { if (line.teacherId) teacher(line.teacherId, line.teacherName ?? "أستاذ").before += line.payable; });
  nextReport.lines.forEach((line) => {
    if (!line.teacherId) return;
    const own = teacher(line.teacherId, line.teacherName ?? "أستاذ");
    own.next += line.payable;
    own.byStudent[line.studentId] = (own.byStudent[line.studentId] ?? 0) + line.payable;
  });
  return <MonthChoiceReview rows={rows} from={from} to={to} income={income} nextIncome={nextIncome} teachers={[...teachers.values()]} />;
}
