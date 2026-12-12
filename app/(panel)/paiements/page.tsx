import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import {
  getMonthBillingReconciliation,
  getOpenInstallments,
  getReceipt,
  listRecentPayments,
} from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh, methodLabel } from "@/lib/format";
import { PaymentForm } from "@/components/payment-form";
import { VoidPaymentButton } from "@/components/void-payment-button";
import { CountUp } from "@/components/count-up";
import { MonthToolbar } from "@/components/toolbar";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ eleve?: string; recu?: string; nouveau?: string; mois?: string; q?: string; echeance?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const isAdmin = profile.role === "admin";
  const params = await searchParams;
  const month = parseMonth(params.mois);
  const showForm = params.nouveau === "1" || Boolean(params.eleve);
  const [installments, history, receipt, reconciliation] = await Promise.all([
    showForm ? getOpenInstallments(supabase, params.eleve) : Promise.resolve([]),
    listRecentPayments(supabase, { month, q: params.q }),
    params.recu ? getReceipt(supabase, params.recu) : Promise.resolve(null),
    getMonthBillingReconciliation(supabase, month),
  ]);
  const mois = monthInputValue(month);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Finances</p>
          <h1>Encaissements</h1>
          <p className="lead">{formatMonth(month)}</p>
        </div>
        <div className="page-actions">
          <Link className="btn-blue" href={`/paiements?mois=${mois}&nouveau=1`}>Nouvel encaissement</Link>
        </div>
      </div>

      <section className="kpi-grid kpi-grid-3" style={{ marginBottom: 14 }}>
        <div className="kpi kpi-blue">
          <p className="kpi-label">Montant dû ({formatMonth(month)})</p>
          <p className="kpi-value"><CountUp value={reconciliation.totalDue} /> <small>DH</small></p>
        </div>
        <div className="kpi kpi-green">
          <p className="kpi-label">Argent réellement encaissé</p>
          <p className="kpi-value"><CountUp value={reconciliation.totalPaid} /> <small>DH</small></p>
        </div>
        <div className="kpi kpi-amber">
          <p className="kpi-label">
            {reconciliation.totalOverpayment > 0 ? "Reste à payer / Trop-perçu" : "Reste à payer"}
          </p>
          <p className="kpi-value"><CountUp value={reconciliation.totalRemaining} /> <small>DH</small></p>
          {reconciliation.totalOverpayment > 0 ? (
            <p className="muted" style={{ fontSize: 12, marginTop: 2 }}>
              Trop-perçu : {formatDh(reconciliation.totalOverpayment)}
            </p>
          ) : null}
        </div>
      </section>

      {reconciliation.variances.length > 0 ? (
        <section className="card" style={{ marginBottom: 14 }}>
          <h2 className="section-title">Soldes ouverts et ajustements ({formatMonth(month)})</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Élève</th>
                  <th className="num">Montant dû</th>
                  <th className="num">Encaissé</th>
                  <th className="num">Reste à payer</th>
                  <th className="num">Trop-perçu</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {reconciliation.variances.slice(0, 15).map((row) => (
                  <tr key={row.studentId}>
                    <td>
                      <Link href={`/eleves/${row.studentId}`}><strong>{row.studentName}</strong></Link>
                    </td>
                    <td className="num money">{formatDh(row.amountDue)}</td>
                    <td className="num money">{formatDh(row.amountPaid)}</td>
                    <td className="num money">
                      {row.remaining > 0 ? <strong>{formatDh(row.remaining)}</strong> : "0 DH"}
                    </td>
                    <td className="num money">
                      {row.overpayment > 0 ? (
                        <span className="pill pill-partial">{formatDh(row.overpayment)}</span>
                      ) : "—"}
                    </td>
                    <td>
                      {row.remaining > 0 ? (
                        <Link className="btn-quiet" href={`/paiements?eleve=${row.studentId}&nouveau=1&mois=${mois}`}>
                          Encaisser
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {receipt ? (
        <div className="card" style={{ marginBottom: 14 }}>
          <p className="form-ok">Encaissement {receipt.receipt} enregistré.</p>
          <p>{receipt.student} · dû {formatDh(receipt.due)} · encaissé {formatDh(receipt.amount)} · reste {formatDh(receipt.remaining)}</p>
          <div className="row" style={{ marginTop: 10 }}>
            <a className="btn-rose" href={`/api/reports/recu?id=${receipt.id}`}>Télécharger le reçu</a>
            <Link className="btn-ghost" href={`/paiements?mois=${mois}&nouveau=1`}>Nouvel encaissement</Link>
          </div>
        </div>
      ) : null}

      {showForm ? (
        <section className="compact-form">
          <h2>Nouvel encaissement</h2>
          {installments.length === 0 ? (
            <p className="muted">Aucune échéance ouverte. <Link href="/eleves/nouveau">Inscrire un élève</Link></p>
          ) : (
            <PaymentForm installments={installments} initialStudent={params.eleve} initialInstallment={params.echeance} />
          )}
        </section>
      ) : null}

      <MonthToolbar month={month} compact />
      <form className="filters filters-search" method="get">
        <input type="hidden" name="mois" value={monthInputValue(month)} />
        <label className="field">Recherche<input name="q" defaultValue={params.q ?? ""} placeholder="Nom ou reçu" /></label>
        <button className="btn-ghost" type="submit">Filtrer</button>
      </form>

      <div className="table-wrap card">
        <table>
          <thead><tr><th>Date</th><th>Élève</th><th>Reçu</th><th>Mode</th><th className="num">Montant</th><th></th></tr></thead>
          <tbody>
            {history.map((payment) => (
              <tr key={payment.id} className={payment.voided ? "pay-row is-voided" : "pay-row"}>
                <td>{formatDay(payment.paidOn)}</td>
                <td><strong>{payment.student}</strong></td>
                <td>
                  <span className="receipt-code">{payment.receipt}</span>
                  {payment.voided ? <span className="pill pill-overdue" style={{ marginInlineStart: 6 }}>Annulé</span> : null}
                </td>
                <td>{methodLabel(payment.method)}</td>
                <td className="num"><strong className="pay-amount">{formatDh(payment.amount)}</strong></td>
                <td>
                  <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                    <a className="btn-quiet" href={`/api/reports/recu?id=${payment.id}`}>Reçu</a>
                    {isAdmin && !payment.voided ? <VoidPaymentButton paymentId={payment.id} receipt={payment.receipt} /> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="list cards-only">
        {history.map((payment) => (
          <div key={payment.id} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{payment.student}</strong></p>
              <p className="muted">{payment.receipt} · {formatDay(payment.paidOn)} · {methodLabel(payment.method)}{payment.voided ? " · annulé" : ""}</p>
            </div>
            <div className="row">
              <span className="money">{formatDh(payment.amount)}</span>
              <a className="btn-quiet" href={`/api/reports/recu?id=${payment.id}`}>Reçu</a>
              {isAdmin && !payment.voided ? <VoidPaymentButton paymentId={payment.id} receipt={payment.receipt} /> : null}
            </div>
          </div>
        ))}
      </div>
      {history.length === 0 ? <p className="muted">Aucun encaissement pour ce filtre.</p> : null}
    </>
  );
}
