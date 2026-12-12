import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getOverdue, type OverdueRow } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import { isStaff } from "@/lib/roles";
import { whatsappLink } from "@/lib/whatsapp";
import { MonthToolbar } from "@/components/toolbar";

function OverdueCard({
  row,
  staff,
}: {
  row: OverdueRow;
  staff: boolean;
}) {
  return (
    <div className="person">
      <div style={{ flex: 1 }}>
        {staff ? (
          <Link href={`/eleves/${row.studentId}`}><strong>{row.studentName}</strong></Link>
        ) : (
          <strong>{row.studentName}</strong>
        )}
        <p className="muted">
          {row.planName} · {formatMonth(row.periodMonth)} · échéance {formatDay(row.dueDate)}
        </p>
        <p className="muted">
          En retard depuis <strong>{row.daysLate} jour{row.daysLate > 1 ? "s" : ""}</strong>
          {staff && row.phone ? ` · ${row.phone}` : ""}
        </p>
      </div>
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ textAlign: "right" }}>
          <span className={`badge ${row.needsCall ? "badge-overdue" : "badge-partial"}`}>
            {row.levelCode || "—"}
          </span>
          <p className="money">{formatDh(row.remaining)}</p>
        </div>
        {staff ? (
          <div className="row" style={{ gap: 8 }}>
            {row.needsCall && row.phone ? (
              <a className="btn-rose" href={`tel:${row.phone.replace(/\s+/g, "")}`}>
                Appeler
              </a>
            ) : null}
            {row.phone ? (
              <a
                className="btn-blue"
                target="_blank"
                rel="noopener noreferrer"
                href={whatsappLink(
                  row.phone,
                  `Salam, Excellence Elboukhari. Rappel : le paiement de ${formatMonth(row.periodMonth)} pour ${row.studentName} (${row.levelCode || "—"}) est de ${formatDh(row.remaining)}. Merci de passer au centre. Chokran 🙏`,
                ) ?? undefined}
                aria-disabled={!whatsappLink(row.phone, "") ? true : undefined}
              >
                WhatsApp
              </a>
            ) : null}
            <Link
              className={row.needsCall ? "btn-ghost" : "btn-rose"}
              href={`/paiements?nouveau=1&eleve=${row.studentId}&echeance=${row.installmentId}`}
            >
              Encaisser
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default async function OverduePage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const raw = (await searchParams).mois;
  const month = raw ? parseMonth(raw) : "all";
  const report = await getOverdue(supabase, month, profile.role);
  const period = month === "all" ? "Toutes les échéances dépassées" : formatMonth(month);
  const exportMonth = month === "all" ? "tous" : monthInputValue(month);
  const displayMonth = month === "all" ? parseMonth(undefined) : month;
  const staff = isStaff(profile.role);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Finances</p>
          <h1>Retards</h1>
          <p className="lead">
            {period} · dès 1 jour de retard · à appeler après {report.callAfterDays} jours
          </p>
        </div>
      </div>
      <MonthToolbar
        month={displayMonth}
        pdfHref={`/api/reports/retards?mois=${exportMonth}`}
        pdfLabel="Exporter PDF"
      >
        <a className="btn-ghost" href="/retards">Tout voir</a>
      </MonthToolbar>

      <div className="grid-stats" style={{ marginBottom: 16 }}>
        <article className="card">
          <p className="stat-label">Impayés (MPI)</p>
          <p className="stat-value">{report.followUp.length}</p>
        </article>
        <article className="card">
          <p className="stat-label">À appeler (&gt; {report.callAfterDays} j)</p>
          <p className="stat-value" style={{ color: "#fc3a72" }}>{report.toCall.length}</p>
        </article>
        <article className="card">
          <p className="stat-label">Reste total</p>
          <p className="stat-value">{formatDh(report.totalRemaining)}</p>
        </article>
      </div>

      <section className="card" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0 }}>À appeler</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          Plus de {report.callAfterDays} jours de retard — risque de quitter le centre. Appelez pour comprendre pourquoi.
        </p>
        {report.toCall.length === 0 ? (
          <p className="muted">Personne à appeler pour le moment.</p>
        ) : (
          <div className="list" style={{ margin: 0 }}>
            {report.toCall.map((row) => (
              <OverdueCard key={row.installmentId} row={row} staff={staff} />
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Impayés (MPI)</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          En retard depuis 1 à {report.callAfterDays} jours — à suivre et encaisser.
        </p>
        {report.followUp.length === 0 ? (
          <p className="muted">Aucun impayé récent.</p>
        ) : (
          <div className="list" style={{ margin: 0 }}>
            {report.followUp.map((row) => (
              <OverdueCard key={row.installmentId} row={row} staff={staff} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
