import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { getTeacherReport } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { MarkTeacherPaidButton } from "@/components/mark-teacher-paid";
import { MonthToolbar } from "@/components/toolbar";
import { TeacherTabs } from "@/components/teacher-tabs";
import { SalariesGrid, type SalaryPlace } from "@/components/salaries-grid";
import { levelLabel } from "@/lib/format";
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
  const tag = localeTag(locale);
  const month = parseMonth((await searchParams).mois);
  const report = await getTeacherReport(supabase, month);
  const teachers = [...report.teachers].sort(
    (a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name, locale === "ar" ? "ar" : "fr"),
  );
  const mois = monthInputValue(month);
  const canPay = profile.role === "admin";

  return (
    <>
      <TeacherTabs role={profile.role} active="salaries" m={m} />
      <div className="page-head">
        <div>
          <p className="kicker">{m.pages.salaries.kicker}</p>
          <h1>{m.pages.salaries.title}</h1>
          <p className="lead">
            {formatMonth(month, tag)} · {m.salaries.toPay} {formatDh(report.totals.remaining, locale)} · {m.salaries.alreadyPaid} {formatDh(report.totals.paid, locale)}
          </p>
        </div>
      </div>
      <MonthToolbar
        month={month}
        monthLabel={m.common.month}
        pdfLabel={m.common.exportPdf}
        pdfHref={`/api/reports/professeur?mois=${mois}`}
      />
      <SalariesGrid
        title={`${m.nav.salaries} · ${formatMonth(month, tag).replace(/^./, (c) => c.toUpperCase())}`}
        mois={mois}
        teachers={report.teachers.map((teacher) => ({
          id: teacher.id,
          name: teacher.name,
          amount: teacher.calculated,
          students: teacher.students,
          places: salaryPlaces(report.lines.filter((line) => line.teacherId === teacher.id), locale),
        }))}
      />
      <div className="table-wrap card">
        <table>
          <thead>
            <tr>
              <th>{m.common.teacher}</th>
              <th className="num">{m.common.students}</th>
              <th className="num">{m.salaries.payable}</th>
              <th className="num">{m.salaries.paidOut}</th>
              <th>{m.salaries.status}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {teachers.map((teacher) => {
              const isPaid = teacher.remaining <= 0 && teacher.paid > 0;
              const noDue = teacher.remaining <= 0 && teacher.paid <= 0;
              return (
                <tr key={teacher.id} className={isPaid ? "row-paid" : undefined}>
                  <td><Link href={`/professeurs/${teacher.id}?mois=${mois}`}>{teacher.name}</Link></td>
                  <td className="num">{teacher.students}</td>
                  <td className="num"><strong>{formatDh(teacher.remaining, locale)}</strong></td>
                  <td className="num">{formatDh(teacher.paid, locale)}</td>
                  <td>
                    {isPaid ? (
                      <span className="badge badge-paid">{m.status.paid}</span>
                    ) : noDue ? (
                      <span className="badge badge-none">{m.status.none}</span>
                    ) : (
                      <span className="badge badge-partial">{m.status.notYet}</span>
                    )}
                  </td>
                  <td>
                    <div className="row" style={{ gap: 8, justifyContent: "flex-end" }}>
                      {canPay ? (
                        <MarkTeacherPaidButton
                          teacherId={teacher.id}
                          month={month}
                          amount={teacher.remaining}
                          isPaid={isPaid}
                          label={m.salaries.markPaid}
                        />
                      ) : null}
                      <a className="btn-quiet" href={`/api/reports/professeur?id=${teacher.id}&mois=${mois}&vue=salaire`}>{m.common.pdf}</a>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="board cards-only">
        {teachers.map((teacher) => {
          const isPaid = teacher.remaining <= 0 && teacher.paid > 0;
          return (
            <div key={teacher.id} className={`board-card${isPaid ? " card-paid" : ""}`}>
              <Link href={`/professeurs/${teacher.id}?mois=${mois}`}>
                <strong>{teacher.name}</strong>
                <p className="amount">{formatDh(teacher.remaining, locale)}</p>
                <p className="muted">
                  {teacher.students} · {m.salaries.paidOut} {formatDh(teacher.paid, locale)}
                  {" · "}
                  {isPaid ? m.status.paid : teacher.remaining > 0 ? m.status.notYet : m.status.none}
                </p>
              </Link>
              <div className="row" style={{ marginTop: 10, gap: 8 }}>
                {canPay ? (
                  <MarkTeacherPaidButton
                    teacherId={teacher.id}
                    month={month}
                    amount={teacher.remaining}
                    isPaid={isPaid}
                    label={m.salaries.markPaid}
                  />
                ) : null}
                <a className="btn-quiet" href={`/api/reports/professeur?id=${teacher.id}&mois=${mois}&vue=salaire`}>{m.common.pdf}</a>
              </div>
            </div>
          );
        })}
      </div>
      {teachers.length === 0 ? <p className="muted">{m.salaries.empty}</p> : null}
    </>
  );
}
