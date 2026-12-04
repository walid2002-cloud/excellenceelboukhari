import { requireRoles } from "@/lib/auth";
import { getMonthlyStatement } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh, policyLabel } from "@/lib/format";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireRoles(["admin", "associate"]);
  const month = parseMonth((await searchParams).mois);
  const statement = await getMonthlyStatement(supabase, month, profile.role);
  const payroll = statement.payroll;
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Bilans</p>
          <h1>{formatMonth(month)}</h1>
          <p className="lead">{profile.role === "associate" ? "Lecture seule. L'export reprend exactement ce filtre." : "Les montants du PDF sont ceux de cet écran."}</p>
        </div>
        <a className="btn-ghost" href={`/api/reports/bilan?mois=${monthInputValue(month)}`}>Télécharger le bilan</a>
      </div>
      <form className="row" method="get">
        <label className="field">Mois<input type="month" name="mois" defaultValue={monthInputValue(month)} /></label>
        <button className="btn-blue" type="submit">Afficher</button>
      </form>
      <section className="grid-stats">
        <article className="card"><p className="stat-label">Élèves actifs</p><p className="stat-value">{statement.dashboard.activeStudents}</p></article>
        <article className="card"><p className="stat-label">Encaissements</p><p className="stat-value">{formatDh(statement.dashboard.collected)}</p></article>
        <article className="card"><p className="stat-label">Retard du mois</p><p className="stat-value">{formatDh(statement.overdue.totalRemaining)}</p></article>
        <article className="card"><p className="stat-label">Reste professeurs</p><p className="stat-value">{formatDh(payroll?.totals.remaining ?? 0)}</p></article>
      </section>
      {payroll ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>Parts professeurs</h2>
          <p className="muted">{policyLabel(payroll.policy)} · calculé {formatDh(payroll.totals.calculated)} · payable {formatDh(payroll.totals.payable)} · versé {formatDh(payroll.totals.paid)}</p>
          {payroll.teachers.map((teacher) => (
            <p key={teacher.id}>{teacher.name} · calculé {formatDh(teacher.calculated)} · versé {formatDh(teacher.paid)} · reste {formatDh(teacher.remaining)}</p>
          ))}
        </section>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Impayés du mois</h2>
        <p className="money">{formatDh(statement.overdue.totalRemaining)}</p>
        <p className="muted">{statement.overdue.rows.length} échéance{statement.overdue.rows.length > 1 ? "s" : ""}</p>
      </section>
    </>
  );
}
