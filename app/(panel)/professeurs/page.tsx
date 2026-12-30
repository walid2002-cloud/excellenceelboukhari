import { pageMonth } from "@/lib/billing-months";
import { requireRoles } from "@/lib/auth";
import { getSalaryCharges, getSimpleOverview, getTeacherReport } from "@/lib/data";
import { formatMonth, monthEnd, monthInputValue, todayInCasablanca } from "@/lib/dates";
import { gainForOwner } from "@/lib/domain/simple-overview";
import { createAdminClient } from "@/lib/supabase/admin";
import { levelLabel } from "@/lib/format";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { CountUp } from "@/components/count-up";
import { MonthToolbar } from "@/components/toolbar";
import { TeacherTabs } from "@/components/teacher-tabs";
import { NoTeacherAlert } from "@/components/no-teacher-alert";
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
  const month = (await pageMonth((await searchParams).mois));
  // Même calcul que la page de consultation, jusqu'à aujourd'hui ou jusqu'à la fin d'un mois passé.
  const today = todayInCasablanca();
  const until = monthEnd(month) < today ? monthEnd(month) : today;
  const [report, { byTeacher: charges }, overview] = await Promise.all([
    getTeacherReport(supabase, month),
    getSalaryCharges(supabase, month),
    getSimpleOverview(createAdminClient(), until, today, month),
  ]);
  // Un salaire saisi dans les charges du mois est déjà payé : on ne le propose pas une deuxième fois.
  const { data: payouts } = await supabase.from("teacher_payouts").select("id, teacher_id, amount_dh, paid_on")
    .eq("period_month", month).is("voided_at", null).order("paid_on");
  const teachers = report.teachers.map((teacher) => {
    const inCharges = charges.get(teacher.id) ?? 0;
    const simple = overview?.teachers.find((item) => item.id === teacher.id);
    return {
      id: teacher.id, name: teacher.name, students: teacher.students, payable: teacher.payable, inCharges, given: teacher.paid + inCharges,
      payouts: (payouts ?? []).filter((payout) => payout.teacher_id === teacher.id)
        .map((payout) => ({ id: payout.id as string, amount: payout.amount_dh as number, paidOn: payout.paid_on as string })),
      money: simple ? { revenue: simple.revenue, salary: simple.salary, gain: gainForOwner(simple), isOwner: simple.isOwner } : null,
      places: salaryPlaces(report.lines.filter((line) => line.teacherId === teacher.id), locale),
    };
  });
  const left = teachers.reduce((sum, teacher) => sum + Math.max(0, teacher.payable - teacher.given), 0);
  const given = teachers.reduce((sum, teacher) => sum + teacher.given, 0);
  const amount = (value: number) => <p className="kpi-value"><bdi><CountUp value={value} /> <small>درهم</small></bdi></p>;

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

      {profile.role === "admin" ? <NoTeacherAlert students={report.withoutTeacher} /> : null}
      {report.teachers.length === 0 ? (
        <p className="muted">{m.salaries.empty}</p>
      ) : (
        <>
          <section className="kpi-grid tf-kpis sb-kpis">
            <article className="kpi-card kpi-highlight">
              <div className="kpi-net-text">
                <p className="kpi-label">{m.salaries.leftTotal}</p>
                {amount(left)}
              </div>
            </article>
            <article className="kpi-card">
              <p className="kpi-label">{m.salaries.paidOut}</p>
              {amount(given)}
            </article>
          </section>
          <SalaryBoard month={month} canPay={profile.role === "admin"} teachers={teachers} />
        </>
      )}
    </>
  );
}
