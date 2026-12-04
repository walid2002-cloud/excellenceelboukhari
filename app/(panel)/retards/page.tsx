import { requireUser } from "@/lib/auth";
import { getOverdue } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import { isStaff } from "@/lib/roles";
import { LevelBadge } from "@/components/ui";

export default async function OverduePage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const raw = (await searchParams).mois;
  const month = raw ? parseMonth(raw) : "all";
  const report = await getOverdue(supabase, month, profile.role);
  const period = month === "all" ? "Toutes les échéances dépassées" : formatMonth(month);
  const exportMonth = month === "all" ? "tous" : monthInputValue(month);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Relances</p>
          <h1>Retards</h1>
          <p className="lead">{period}</p>
        </div>
        <a className="btn-ghost" href={`/api/reports/retards?mois=${exportMonth}`}>Exporter le PDF</a>
      </div>
      <form className="filters" method="get">
        <label className="field">Mois<input type="month" name="mois" defaultValue={month === "all" ? "" : monthInputValue(month)} /></label>
        <button className="btn-blue" type="submit">Filtrer</button>
        <a className="btn-ghost" href="/retards">Tout voir</a>
      </form>
      <div className="grid-stats" style={{ marginBottom: 16 }}>
        <article className="card"><p className="stat-label">Dû</p><p className="stat-value">{formatDh(report.totalDue)}</p></article>
        <article className="card"><p className="stat-label">Encaissé</p><p className="stat-value">{formatDh(report.totalPaid)}</p></article>
        <article className="card"><p className="stat-label">Reste</p><p className="stat-value">{formatDh(report.totalRemaining)}</p></article>
      </div>
      <div className="list">
        {report.rows.map((row) => (
          <div key={`${row.studentId}-${row.periodMonth}-${row.planName}`} className="person">
            <div style={{ flex: 1 }}>
              {isStaff(profile.role) ? <a href={`/eleves/${row.studentId}`}><strong>{row.studentName}</strong></a> : <strong>{row.studentName}</strong>}
              <p className="muted">{row.planName} · {formatMonth(row.periodMonth)} · échéance {formatDay(row.dueDate)}</p>
              {row.phone ? <p className="muted">{row.phone}</p> : null}
              <p className="muted">Dû {formatDh(row.amountDue)} · encaissé {formatDh(row.paid)}</p>
            </div>
            <div style={{ textAlign: "right" }}>
              <LevelBadge code={row.levelCode} color={row.levelCode === "3AC" ? "#FDB944" : row.levelCode === "TCS" ? "#2BC4A0" : row.levelCode === "2BAC" ? "#FC3A72" : "#524EFD"} />
              <p className="money">{formatDh(row.remaining)}</p>
            </div>
          </div>
        ))}
        {report.rows.length === 0 ? <p className="muted">Aucun retard sur cette période.</p> : null}
      </div>
    </>
  );
}
