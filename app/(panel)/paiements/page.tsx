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
          <p className="kicker">الفلوس</p>
          <h1>اللي خلصو</h1>
          <p className="lead">{formatMonth(month)}</p>
        </div>
        <div className="page-actions">
          <Link className="btn-blue" href={`/paiements?mois=${mois}&nouveau=1`}>خلّص تلميذ</Link>
        </div>
      </div>

      <section className="kpi-grid kpi-grid-3" style={{ marginBottom: 14 }}>
        <div className="kpi kpi-blue">
          <p className="kpi-label">خاصو يتخلّص ({formatMonth(month)})</p>
          <p className="kpi-value"><CountUp value={reconciliation.totalDue} /> <small>درهم</small></p>
        </div>
        <div className="kpi kpi-green">
          <p className="kpi-label">الفلوس اللي دخلو</p>
          <p className="kpi-value"><CountUp value={reconciliation.totalPaid} /> <small>درهم</small></p>
        </div>
        <div className="kpi kpi-amber">
          <p className="kpi-label">
            {reconciliation.totalOverpayment > 0 ? "شحال باقي" : "باقي ليه"}
          </p>
          <p className="kpi-value"><CountUp value={reconciliation.totalRemaining} /> <small>درهم</small></p>
          {reconciliation.totalOverpayment > 0 ? (
            <p className="muted" style={{ fontSize: 12, marginTop: 2 }}>
              خلصو كثر: {formatDh(reconciliation.totalOverpayment)}
            </p>
          ) : null}
        </div>
      </section>

      {reconciliation.variances.length > 0 ? (
        <section className="card" style={{ marginBottom: 14 }}>
          <h2 className="section-title">اللي باقي ليهم ({formatMonth(month)})</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>التلميذ</th>
                  <th className="num">خاصو يخلّص</th>
                  <th className="num">خلّص</th>
                  <th className="num">باقي ليه</th>
                  <th className="num">خلّص كثر</th>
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
                      {row.remaining > 0 ? <strong>{formatDh(row.remaining)}</strong> : formatDh(0)}
                    </td>
                    <td className="num money">
                      {row.overpayment > 0 ? (
                        <span className="pill pill-partial">{formatDh(row.overpayment)}</span>
                      ) : "—"}
                    </td>
                    <td>
                      {row.remaining > 0 ? (
                        <Link className="btn-quiet" href={`/paiements?eleve=${row.studentId}&nouveau=1&mois=${mois}`}>
                          خلّص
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
          <p className="form-ok">الخلاص {receipt.receipt} تسجل.</p>
          <p>{receipt.student} · خاصو {formatDh(receipt.due)} · خلّص {formatDh(receipt.amount)} · باقي {formatDh(receipt.remaining)}</p>
          <div className="row" style={{ marginTop: 10 }}>
            <a className="btn-rose" href={`/api/reports/recu?id=${receipt.id}`}>هبّط الوصل</a>
            <Link className="btn-ghost" href={`/paiements?mois=${mois}&nouveau=1`}>خلّص تلميذ</Link>
          </div>
        </div>
      ) : null}

      {showForm ? (
        <section className="compact-form">
          <h2>خلّص تلميذ</h2>
          {installments.length === 0 ? (
            <p className="muted">ما باقي والو. <Link href="/eleves/nouveau">سجّل تلميذ جديد</Link></p>
          ) : (
            <PaymentForm installments={installments} initialStudent={params.eleve} initialInstallment={params.echeance} />
          )}
        </section>
      ) : null}

      <MonthToolbar month={month} compact />
      <form className="filters filters-search" method="get">
        <input type="hidden" name="mois" value={monthInputValue(month)} />
        <label className="field">قلّب<input name="q" defaultValue={params.q ?? ""} placeholder="السمية ولا الوصل" /></label>
        <button className="btn-ghost" type="submit">قلّب</button>
      </form>

      <div className="table-wrap card">
        <table>
          <thead><tr><th>النهار</th><th>التلميذ</th><th>الوصل</th><th>كيفاش</th><th className="num">شحال</th><th></th></tr></thead>
          <tbody>
            {history.map((payment) => (
              <tr key={payment.id} className={payment.voided ? "pay-row is-voided" : "pay-row"}>
                <td>{formatDay(payment.paidOn)}</td>
                <td><strong>{payment.student}</strong></td>
                <td>
                  <span className="receipt-code">{payment.receipt}</span>
                  {payment.voided ? <span className="pill pill-overdue" style={{ marginInlineStart: 6 }}>ملغي</span> : null}
                </td>
                <td>{methodLabel(payment.method)}</td>
                <td className="num"><strong className="pay-amount">{formatDh(payment.amount)}</strong></td>
                <td>
                  <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                    <a className="btn-quiet" href={`/api/reports/recu?id=${payment.id}`}>الوصل</a>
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
              <p className="muted">{payment.receipt} · {formatDay(payment.paidOn)} · {methodLabel(payment.method)}{payment.voided ? " · ملغي" : ""}</p>
            </div>
            <div className="row">
              <span className="money">{formatDh(payment.amount)}</span>
              <a className="btn-quiet" href={`/api/reports/recu?id=${payment.id}`}>الوصل</a>
              {isAdmin && !payment.voided ? <VoidPaymentButton paymentId={payment.id} receipt={payment.receipt} /> : null}
            </div>
          </div>
        ))}
      </div>
      {history.length === 0 ? <p className="muted">ما لقينا والو.</p> : null}
    </>
  );
}
