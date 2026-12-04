import { notFound } from "next/navigation";
import { voidPayoutAction } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getTeacherReport, listTeachers } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh, policyLabel } from "@/lib/format";
import { StateForm, Submit } from "@/components/ui";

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
  const summary = report.teachers[0] ?? { calculated: 0, payable: 0, paid: 0, remaining: 0 };
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Relevé</p>
          <h1>{teacher.full_name}</h1>
          <p className="lead">{formatMonth(month)} · {policyLabel(report.policy)}</p>
        </div>
        <a className="btn-ghost" href={`/api/reports/professeur?id=${id}&mois=${monthInputValue(month)}`}>Exporter</a>
      </div>
      <div className="grid-stats" style={{ marginBottom: 16 }}>
        <article className="card"><p className="stat-label">Calculé</p><p className="stat-value">{formatDh(summary.calculated)}</p></article>
        <article className="card"><p className="stat-label">Payable</p><p className="stat-value">{formatDh(summary.payable)}</p></article>
        <article className="card"><p className="stat-label">Versé</p><p className="stat-value">{formatDh(summary.paid)}</p></article>
        <article className="card"><p className="stat-label">Reste à verser</p><p className="stat-value">{formatDh(summary.remaining)}</p></article>
      </div>
      <div className="list">
        {report.lines.map((line, index) => (
          <div key={`${line.studentId}-${line.subjectCode}-${index}`} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{line.studentName}</strong> · {line.subjectName}</p>
              <p className="muted">{line.groupName ?? "Sans groupe"} · {line.planName}{line.missingRule ? " · règle manquante" : ""}{line.unassigned ? " · non affecté" : ""}</p>
            </div>
            <div style={{ textAlign: "right" }}>
              <p className="money">{formatDh(line.calculated)}</p>
              <p className="muted">payable {formatDh(line.payable)}</p>
            </div>
          </div>
        ))}
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Versements</h2>
        {report.payouts.length === 0 ? <p className="muted">Aucun versement ce mois.</p> : report.payouts.map((payout) => (
          <div key={payout.id} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{formatDh(payout.amount)}</strong> · {formatDay(payout.paidOn)}</p>
              <p className="muted">{payout.notes ?? ""}{payout.voided ? " · annulé" : ""}</p>
            </div>
            {profile.role === "admin" && !payout.voided ? (
              <StateForm action={voidPayoutAction}>
                <input type="hidden" name="payout_id" value={payout.id} />
                <label className="field">Motif<input name="reason" required /></label>
                <Submit variant="btn-ghost">Annuler</Submit>
              </StateForm>
            ) : null}
          </div>
        ))}
      </section>
    </>
  );
}
