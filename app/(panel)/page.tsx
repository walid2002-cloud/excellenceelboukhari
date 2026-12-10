import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getCollectionsSeries, getDashboard } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh, methodLabel } from "@/lib/format";
import { canSeeCharges, canSeePayroll, isStaff } from "@/lib/roles";
import { CollectionsChart } from "@/components/collections-chart";
import { MonthToolbar } from "@/components/toolbar";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const month = parseMonth((await searchParams).mois);
  const [data, series] = await Promise.all([
    getDashboard(supabase, month, profile.role),
    getCollectionsSeries(supabase, 12, month),
  ]);
  const mois = monthInputValue(month);
  const recent = data.recent.slice(0, 6);

  return (
    <>
      <div className="page-head dash-head">
        <div>
          <h1>Tableau de bord</h1>
          <p className="lead">
            {formatMonth(month)} · Bonjour {profile.full_name.split(" ")[0]}
          </p>
        </div>
        <MonthToolbar month={month} compact />
      </div>

      <section className="grid-stats dash-stats">
        {isStaff(profile.role) ? (
          <Link href={`/paiements?mois=${mois}`} className="card stat-link">
            <p className="stat-label">Encaissements</p>
            <p className="stat-value">{formatDh(data.collected)}</p>
          </Link>
        ) : (
          <article className="card">
            <p className="stat-label">Encaissements</p>
            <p className="stat-value">{formatDh(data.collected)}</p>
          </article>
        )}
        <Link href={`/retards?mois=${mois}`} className="card stat-link">
          <p className="stat-label">Impayés</p>
          <p className="stat-value">{formatDh(data.monthOverdue)}</p>
        </Link>
        {canSeePayroll(profile.role) ? (
          <Link href={`/professeurs?mois=${mois}`} className="card stat-link">
            <p className="stat-label">Salaire des profs</p>
            <p className="stat-value">{formatDh(data.teacherRemaining)}</p>
            <p className="muted">Versé {formatDh(data.teacherPaid)}</p>
          </Link>
        ) : (
          <article className="card">
            <p className="stat-label">Élèves actifs</p>
            <p className="stat-value">{data.activeStudents}</p>
          </article>
        )}
        {canSeeCharges(profile.role) ? (
          <Link href={`/charges?mois=${mois}`} className="card stat-link">
            <p className="stat-label">Charges payées</p>
            <p className="stat-value">{formatDh(data.chargesPaid)}</p>
            <p className="muted">Reste {formatDh(data.chargesRemaining)}</p>
          </Link>
        ) : (
          <article className="card">
            <p className="stat-label">Tous les retards</p>
            <p className="stat-value">{formatDh(data.allOverdue)}</p>
          </article>
        )}
      </section>

      <section className="card dash-recent">
        <div className="dash-recent-head">
          <h2 style={{ margin: 0 }}>Derniers encaissements</h2>
          {isStaff(profile.role) ? (
            <Link className="btn-ghost" href={`/paiements?mois=${mois}`}>Voir la caisse</Link>
          ) : null}
        </div>
        {recent.length === 0 ? (
          <p className="muted">Aucun encaissement sur cette période.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Élève</th>
                    <th>Reçu</th>
                    <th>Mode</th>
                    <th className="num">Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((payment) => (
                    <tr key={payment.id}>
                      <td>{payment.student}</td>
                      <td>{payment.receipt}{payment.voided ? " · annulé" : ""}</td>
                      <td>{methodLabel(payment.method)} · {formatDay(payment.paidOn)}</td>
                      <td className="num">{formatDh(payment.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="list cards-only">
              {recent.map((payment) => (
                <div key={payment.id} className="person">
                  <div style={{ flex: 1 }}>
                    <p><strong>{payment.student}</strong></p>
                    <p className="muted">
                      {payment.receipt} · {methodLabel(payment.method)}
                      {payment.voided ? " · annulé" : ""}
                    </p>
                  </div>
                  <span className="money">{formatDh(payment.amount)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <CollectionsChart series={series} focusMonth={month} />
    </>
  );
}
