import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { getCollectionsSeries, getMonthlyStatement } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh, policyLabel } from "@/lib/format";
import { CollectionsChart } from "@/components/collections-chart";
import { MonthToolbar } from "@/components/toolbar";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireRoles(["admin", "associate"]);
  const month = parseMonth((await searchParams).mois);
  const [statement, series] = await Promise.all([
    getMonthlyStatement(supabase, month, profile.role),
    getCollectionsSeries(supabase, 12, month),
  ]);
  const payroll = statement.payroll;
  const cash = statement.cash;
  const mois = monthInputValue(month);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Finances</p>
          <h1>Bilan</h1>
          <p className="lead">{formatMonth(month)} · solde {formatDh(cash.cashBalance)}</p>
        </div>
      </div>
      <MonthToolbar month={month} pdfHref={`/api/reports/bilan?mois=${mois}`} pdfLabel="Exporter le bilan">
        <Link className="btn-ghost" href="/bilans/comparaison">Comparer deux mois</Link>
      </MonthToolbar>

      <CollectionsChart series={series} focusMonth={month} />

      <section className="grid-stats" style={{ marginTop: 16 }}>
        <article className="card"><p className="stat-label">Encaissements</p><p className="stat-value">{formatDh(cash.collected)}</p></article>
        <article className="card"><p className="stat-label">Salaires versés</p><p className="stat-value">{formatDh(cash.teacherPaid)}</p></article>
        <article className="card"><p className="stat-label">Charges payées</p><p className="stat-value">{formatDh(cash.chargesPaid)}</p></article>
        <article className="card"><p className="stat-label">Solde de trésorerie</p><p className="stat-value">{formatDh(cash.cashBalance)}</p></article>
      </section>
      <p className="muted" style={{ marginTop: 8 }}>
        Solde = encaissements − salaires versés − charges payées.
      </p>

      <section className="grid-stats" style={{ marginTop: 16 }}>
        <article className="card"><p className="stat-label">Impayés élèves</p><p className="stat-value">{formatDh(statement.overdue.totalRemaining)}</p></article>
        <article className="card"><p className="stat-label">Salaires restant à verser</p><p className="stat-value">{formatDh(payroll?.totals.remaining ?? 0)}</p></article>
        <article className="card"><p className="stat-label">Charges restant à payer</p><p className="stat-value">{formatDh(cash.chargesRemaining)}</p></article>
        <article className="card"><p className="stat-label">Élèves actifs</p><p className="stat-value">{statement.dashboard.activeStudents}</p></article>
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
    </>
  );
}
