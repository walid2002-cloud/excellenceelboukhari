import { notFound } from "next/navigation";
import { requireRoles } from "@/lib/auth";
import { getTeacherReport, listTeachers } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import { PayoutForm } from "@/components/payout-form";

export default async function TeacherPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mois?: string }>;
}) {
  const { id } = await params;
  const month = parseMonth((await searchParams).mois);
  const { supabase, profile } = await requireRoles(["admin", "associate"]);
  const [teachers, report] = await Promise.all([
    listTeachers(supabase),
    getTeacherReport(supabase, month, id),
  ]);
  const teacher = teachers.find((item) => item.id === id);
  if (!teacher) notFound();
  const summary = report.teachers[0] ?? { calculated: 0, students: 0 };
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker"><a href={`/enseignants`}>← Professeurs</a></p>
          <h1>{teacher.full_name}</h1>
          <p className="lead">
            {formatMonth(month)} · {summary.students} élève{summary.students > 1 ? "s" : ""} · à payer{" "}
            <strong>{formatDh(summary.payable ?? summary.calculated)}</strong>
          </p>
        </div>
        <span className="salary-total">{formatDh(summary.payable ?? summary.calculated)}</span>
      </div>
      <div className="toolbar">
        <a className="btn-blue toolbar-pdf" href={`/api/reports/professeur?id=${id}&mois=${monthInputValue(month)}`}>PDF élèves</a>
      </div>
      <div className="list">
        {report.lines.length === 0 ? <p className="muted">Aucun élève ce mois.</p> : report.lines.map((line, index) => (
          <div key={`${line.studentId}-${line.subjectCode}-${index}`} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{line.studentName}</strong></p>
              <p className="muted">{line.subjectName}{line.groupName ? ` · ${line.groupName}` : ""}</p>
            </div>
            <span className="money">{line.missingRule ? "À renseigner" : formatDh(line.calculated)}</span>
          </div>
        ))}
      </div>
      {profile.role === "admin" ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>Versement</h2>
          <PayoutForm teachers={[teacher]} month={month} />
        </section>
      ) : null}
    </>
  );
}
