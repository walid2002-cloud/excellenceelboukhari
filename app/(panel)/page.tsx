import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getDashboard } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh, methodLabel } from "@/lib/format";
import { canSeePayroll, isStaff } from "@/lib/roles";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const month = parseMonth((await searchParams).mois);
  const data = await getDashboard(supabase, month, profile.role);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Tableau de bord</p>
          <h1>{formatMonth(month)}</h1>
          <p className="lead">Bonjour {profile.full_name.split(" ")[0]}.</p>
        </div>
        <form className="row" method="get">
          <label className="field">Mois<input type="month" name="mois" defaultValue={monthInputValue(month)} /></label>
          <button className="btn-blue" type="submit">Afficher</button>
        </form>
      </div>
      <section className="grid-stats">
        <article className="card"><p className="stat-label">Élèves actifs</p><p className="stat-value">{data.activeStudents}</p></article>
        <article className="card"><p className="stat-label">Encaissements du mois</p><p className="stat-value">{formatDh(data.collected)}</p></article>
        <article className="card">
          <p className="stat-label">Retard de ce mois</p>
          <p className="stat-value">{formatDh(data.monthOverdue)}</p>
          <Link href="/retards">Tous les retards · {formatDh(data.allOverdue)}</Link>
        </article>
        {canSeePayroll(profile.role) ? (
          <article className="card">
            <p className="stat-label">Reste à verser aux professeurs</p>
            <p className="stat-value">{formatDh(data.teacherRemaining)}</p>
            <p className="muted">Calculé {formatDh(data.teacherCalculated)}</p>
          </article>
        ) : (
          <article className="card"><p className="stat-label">Échéances</p><p className="lead">Les parts professeurs sont réservées à l'administration et à l'associé.</p></article>
        )}
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="page-head">
          <h2 style={{ margin: 0 }}>Dernières opérations</h2>
          {isStaff(profile.role) ? <Link className="btn-rose" href="/paiements">Encaisser</Link> : null}
        </div>
        {data.recent.length === 0 ? <p className="muted">Aucun encaissement sur cette période.</p> : (
          <div className="list">
            {data.recent.map((payment) => (
              <div key={payment.id} className="person">
                <div style={{ flex: 1 }}>
                  <p><strong>{payment.student}</strong></p>
                  <p className="muted">{payment.receipt} · {methodLabel(payment.method)}{payment.voided ? " · annulé" : ""}</p>
                </div>
                <span className="money">{formatDh(payment.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
