import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getOverdue, type OverdueRow } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import { isStaff } from "@/lib/roles";
import { whatsappLink } from "@/lib/whatsapp";
import { MonthToolbar } from "@/components/toolbar";
import { CountUp } from "@/components/count-up";
import { AlertCircle, CheckCircle2, PhoneCall, Wallet } from "lucide-react";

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
          {staff && row.phone ? ` · Parent ${row.phone}` : ""}
          {staff && row.studentPhone && row.studentPhone !== row.phone ? ` · Élève ${row.studentPhone}` : ""}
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
            {row.phone ? (
              <a className="btn-rose" href={`tel:${row.phone.replace(/\s+/g, "")}`}>
                Appeler{row.studentPhone && row.studentPhone !== row.phone ? " parent" : ""}
              </a>
            ) : null}
            {row.studentPhone && row.studentPhone !== row.phone ? (
              <a className="btn-ghost" href={`tel:${row.studentPhone.replace(/\s+/g, "")}`}>
                Appeler élève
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

      <section className="today-strip retard-strip">
        <div className={report.toCall.length > 0 ? "today-card today-danger" : "today-card"}>
          <span className="today-icon" aria-hidden="true"><PhoneCall size={18} /></span>
          <span className="today-text">
            <span className="today-label">À appeler</span>
            <strong><CountUp value={report.toCall.length} /></strong>
            <span className="today-sub">plus de {report.callAfterDays} jours de retard</span>
          </span>
        </div>
        <div className={report.followUp.length > 0 ? "today-card today-warn" : "today-card"}>
          <span className="today-icon" aria-hidden="true"><AlertCircle size={18} /></span>
          <span className="today-text">
            <span className="today-label">Impayés récents</span>
            <strong><CountUp value={report.followUp.length} /></strong>
            <span className="today-sub">1 à {report.callAfterDays} jours de retard</span>
          </span>
        </div>
        <div className={report.totalRemaining > 0 ? "today-card today-warn" : "today-card today-ok"}>
          <span className="today-icon" aria-hidden="true"><Wallet size={18} /></span>
          <span className="today-text">
            <span className="today-label">Reste à encaisser</span>
            <strong><CountUp value={report.totalRemaining} /> DH</strong>
            <span className="today-sub">{period}</span>
          </span>
        </div>
      </section>

      {report.rows.length === 0 ? (
        <section className="empty-hero">
          <span className="empty-hero-icon" aria-hidden="true"><CheckCircle2 size={44} /></span>
          <h2>Aucun retard</h2>
          <p className="muted">Tous les élèves sont à jour{month === "all" ? "" : ` pour ${formatMonth(month)}`}. Rien à relancer.</p>
        </section>
      ) : (
        <>
          {report.toCall.length > 0 ? (
            <section className="retard-section is-danger">
              <div className="retard-section-head">
                <h2>À appeler <span className="retard-count">{report.toCall.length}</span></h2>
                <p className="muted">Plus de {report.callAfterDays} jours de retard : risque de quitter le centre. Appelez pour comprendre pourquoi.</p>
              </div>
              <div className="list" style={{ margin: 0 }}>
                {report.toCall.map((row) => (
                  <OverdueCard key={row.installmentId} row={row} staff={staff} />
                ))}
              </div>
            </section>
          ) : null}
          {report.followUp.length > 0 ? (
            <section className="retard-section is-warn">
              <div className="retard-section-head">
                <h2>Impayés récents <span className="retard-count">{report.followUp.length}</span></h2>
                <p className="muted">En retard depuis 1 à {report.callAfterDays} jours : un message WhatsApp suffit souvent.</p>
              </div>
              <div className="list" style={{ margin: 0 }}>
                {report.followUp.map((row) => (
                  <OverdueCard key={row.installmentId} row={row} staff={staff} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </>
  );
}
