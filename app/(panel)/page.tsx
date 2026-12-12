import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getCollectionsSeries, getDashboard, getLevels, getLevelsMonthMoney, getMonthKpis } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, parseMonth, shiftMonth } from "@/lib/dates";
import { formatDh, levelLabel, methodLabel } from "@/lib/format";
import { LevelBadge } from "@/components/ui";
import { canSeeCharges, canSeePayroll, isStaff } from "@/lib/roles";
import { CollectionsChart } from "@/components/collections-chart";
import { MonthToolbar } from "@/components/toolbar";
import { DashKpis } from "@/components/dash-kpis";
import { LevelRevenueDonut } from "@/components/level-revenue-donut";
import { CountUp } from "@/components/count-up";
import { AlertCircle, Banknote, PhoneCall, Wallet } from "lucide-react";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const month = parseMonth((await searchParams).mois);
  const showKpis = canSeePayroll(profile.role) && canSeeCharges(profile.role);
  const prevMonth = shiftMonth(month, -1);
  const [data, series, kpisNow, kpisBefore, levels, levelMoney] = await Promise.all([
    getDashboard(supabase, month, profile.role),
    getCollectionsSeries(supabase, 12, month),
    showKpis ? getMonthKpis(supabase, month, profile.role) : Promise.resolve(null),
    showKpis ? getMonthKpis(supabase, prevMonth, profile.role) : Promise.resolve(null),
    profile.role !== "absences" ? getLevels(supabase).catch(() => []) : Promise.resolve([]),
    profile.role !== "absences" ? getLevelsMonthMoney(supabase, month).catch(() => null) : Promise.resolve(null),
  ]);
  const prevLabel = formatMonth(prevMonth).split(" ")[0].replace(/^./, (c) => c.toUpperCase());
  const shortMonth = (value: string) =>
    new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(new Date(`${value.slice(0, 7)}-01T00:00:00Z`)).replace(".", "");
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

      {isStaff(profile.role) || profile.role === "associate" ? (
        <section className="today-strip" aria-label="Aujourd'hui">
          {isStaff(profile.role) ? (
            <Link href={`/paiements?mois=${mois}`} className="today-card today-ok">
              <span className="today-icon" aria-hidden="true"><Banknote size={18} /></span>
              <span className="today-text">
                <span className="today-label">Encaissé aujourd&apos;hui</span>
                <strong><CountUp value={data.collectedToday} /> DH</strong>
                <span className="today-sub">{data.paymentsToday} reçu{data.paymentsToday > 1 ? "s" : ""}</span>
              </span>
            </Link>
          ) : null}
          <Link href="/retards" className={data.toCallCount > 0 ? "today-card today-danger" : "today-card"}>
            <span className="today-icon" aria-hidden="true"><PhoneCall size={18} /></span>
            <span className="today-text">
              <span className="today-label">À appeler</span>
              <strong><CountUp value={data.toCallCount} /></strong>
              <span className="today-sub">plus de 5 jours de retard</span>
            </span>
          </Link>
          <Link href="/retards" className={data.followUpCount > 0 ? "today-card today-warn" : "today-card"}>
            <span className="today-icon" aria-hidden="true"><AlertCircle size={18} /></span>
            <span className="today-text">
              <span className="today-label">Impayés récents</span>
              <strong><CountUp value={data.followUpCount} /></strong>
              <span className="today-sub">1 à 5 jours de retard</span>
            </span>
          </Link>
          <Link href="/retards" className="today-card">
            <span className="today-icon" aria-hidden="true"><Wallet size={18} /></span>
            <span className="today-text">
              <span className="today-label">Reste à encaisser</span>
              <strong><CountUp value={data.allOverdue} /> DH</strong>
              <span className="today-sub">{data.overdueStudents} élève{data.overdueStudents > 1 ? "s" : ""} en retard</span>
            </span>
          </Link>
        </section>
      ) : null}

      {kpisNow && kpisBefore ? (
        <DashKpis now={kpisNow} before={kpisBefore} prevLabel={prevLabel} prevShort={shortMonth(prevMonth)} nowShort={shortMonth(month)} />
      ) : (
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
      )}

      {levels.length > 0 && levelMoney ? (
        <LevelRevenueDonut
          monthLabel={formatMonth(month)}
          linkLevels={isStaff(profile.role)}
          slices={levels.map((level) => {
            const money = levelMoney.get(level.id);
            return {
              id: level.id,
              code: level.code,
              name: level.name,
              color: level.color,
              students: money?.students ?? 0,
              collected: money?.collected ?? 0,
              remaining: money?.remaining ?? 0,
            };
          })}
        />
      ) : null}

      {levels.length > 0 && isStaff(profile.role) ? (
        <section style={{ marginBottom: 18 }}>
          <h2 style={{ margin: "0 0 10px" }}>Groupes</h2>
          <div className="class-list">
            {levels.map((level) => (
              <Link key={level.id} href={`/eleves/niveaux/${level.id}`} className="class-row" style={{ color: "inherit", textDecoration: "none" }}>
                <div className="class-row-main">
                  <LevelBadge code={level.code} color={level.color} />
                  <div>
                    <strong>{levelLabel(level.code)}</strong>
                    <p className="muted">{level.name}</p>
                  </div>
                </div>
                <div className="class-row-count">
                  <span className="stat-value" style={{ fontSize: 22 }}>{levelMoney?.get(level.id)?.students ?? 0}</span>
                  <span className="muted">élèves</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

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
