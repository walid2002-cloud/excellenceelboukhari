import { requireRoles } from "@/lib/auth";
import { getSalaryChargesByTeacher, getTeacherReport } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { levelLabel } from "@/lib/format";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { CountUp } from "@/components/count-up";
import { MonthToolbar } from "@/components/toolbar";
import { TeacherTabs } from "@/components/teacher-tabs";
import { SalaryBoard, type SalaryPlace } from "@/components/salary-board";
import type { ShareLine } from "@/lib/domain/billing";
import type { Locale } from "@/lib/i18n/messages";

/** Détail d'un prof : élèves et montant par niveau · matière · groupe. */
function salaryPlaces(lines: ShareLine[], locale: Locale): SalaryPlace[] {
  const map = new Map<string, { label: string; group: string | null; students: Set<string>; amount: number }>();
  for (const line of lines) {
    const label = `${levelLabel(line.levelCode, locale)} · ${line.subjectName}`;
    const key = `${label}|${line.groupName ?? ""}`;
    const entry = map.get(key) ?? { label, group: line.groupName, students: new Set<string>(), amount: 0 };
    entry.students.add(line.studentId);
    entry.amount += line.calculated;
    map.set(key, entry);
  }
  return [...map.values()]
    .map((entry) => ({ label: entry.label, group: entry.group, students: entry.students.size, amount: entry.amount }))
    .sort((a, b) => b.amount - a.amount);
}

export default async function TeachersPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const [{ supabase, profile }, locale] = await Promise.all([
    requireRoles(["admin", "associate"]),
    getLocale(),
  ]);
  const m = getMessages(locale);
  const month = parseMonth((await searchParams).mois);
  const [report, charges] = await Promise.all([
    getTeacherReport(supabase, month),
    getSalaryChargesByTeacher(supabase, month),
  ]);
  const { totals } = report;
  const amount = (value: number) => <p className="kpi-value"><bdi><CountUp value={value} /> <small>DH</small></bdi></p>;

  return (
    <>
      <TeacherTabs role={profile.role} active="salaries" m={m} />
      <div className="page-head">
        <div>
          <h1>{m.pages.salaries.title}</h1>
          <p className="lead">{formatMonth(month, localeTag(locale))}</p>
        </div>
        <MonthToolbar
          month={month}
          monthLabel={m.common.month}
          pdfLabel={m.common.exportPdf}
          pdfHref={`/api/reports/professeur?mois=${monthInputValue(month)}`}
          compact
        />
      </div>

      {report.teachers.length === 0 ? (
        <p className="muted">{m.salaries.empty}</p>
      ) : (
        <>
          <section className="kpi-grid tf-kpis sb-kpis">
            <article className="kpi-card kpi-highlight">
              <div className="kpi-net-text">
                <p className="kpi-label">{m.salaries.leftTotal}</p>
                {amount(totals.remaining)}
                <p className="kpi-foot">{m.salaries.leftHint}</p>
              </div>
            </article>
            <article className="kpi-card">
              <p className="kpi-label">{m.salaries.paidOut}</p>
              {amount(totals.paid)}
              <p className="kpi-foot">{m.salaries.paidHint}</p>
            </article>
            <article className="kpi-card">
              <p className="kpi-label">{m.salaries.fullTotal}</p>
              {amount(totals.calculated)}
              <p className="kpi-foot">{m.salaries.fullHint}</p>
            </article>
          </section>
          <SalaryBoard
            month={month}
            canPay={profile.role === "admin"}
            locale={locale}
            m={m.salaries}
            teachers={report.teachers.map((teacher) => ({
              ...teacher,
              inCharges: charges.get(teacher.id) ?? 0,
              places: salaryPlaces(report.lines.filter((line) => line.teacherId === teacher.id), locale),
            }))}
          />
        </>
      )}
    </>
  );
}
