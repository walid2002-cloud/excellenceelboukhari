import { getWorkingMonth, monthChoices, pageMonth } from "@/lib/billing-months";
import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { getPaymentBoard, getReceipt, getSettings, getStudentBills, listRecentPayments } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue } from "@/lib/dates";
import { formatDh, methodLabel } from "@/lib/format";
import { toPayCard } from "@/lib/pay-cards";
import { PaymentForm } from "@/components/payment-form";
import { VoidPaymentButton } from "@/components/void-payment-button";
import { PAY_KINDS } from "@/lib/domain/pay-kind";
import { PayCards } from "@/components/pay-cards";
import { PaidHero } from "@/components/pay-hero";

/** Seulement les élèves inscrits qui ont payé : combien, pour quelles matières, avec quelle réduction. */
export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ eleve?: string; recu?: string; nouveau?: string; mois?: string; avis?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const params = await searchParams;
  const month = await pageMonth(params.mois);
  const showForm = params.nouveau === "1" || Boolean(params.eleve);
  const choices = monthChoices(await getWorkingMonth());
  const [students, settings, history, receipt, board] = await Promise.all([
    showForm ? getStudentBills(supabase, params.eleve) : Promise.resolve([]),
    getSettings(supabase),
    listRecentPayments(supabase, { month, limit: 1000 }),
    params.recu ? getReceipt(supabase, params.recu) : Promise.resolve(null),
    getPaymentBoard(supabase, month, profile.role),
  ]);
  const mois = monthInputValue(month);
  const total = board.paid.reduce((sum, row) => sum + row.balance.paid, 0);
  const reductions = board.paid.filter((row) => row.reduction > 0);
  return (
    <div className="pb">
      <div className="pb-head">
        <div>
          <h1>اللي خلصو</h1>
          <p>{formatMonth(month)} · غير التلامذ المسجلين اللي عطاو الفلوس.</p>
        </div>
        <Link className="btn-blue" href={`/paiements?mois=${mois}&nouveau=1`}>خلّص تلميذ</Link>
      </div>

      {receipt ? (
        <div className="card" style={{ marginBottom: 14 }}>
          <p className="form-ok">{receipt.student} خلّص {formatDh(receipt.amount)}. الوصل {receipt.receipt}.</p>
          {params.avis ? <p className="form-error">الخلاص تسجل، ولكن الريدكسيون ما تسجلاتش للشهر الجاي. سجلها من الفيش ديال التلميذ.</p> : null}
          <div className="row" style={{ marginTop: 10 }}>
            <a className="btn-rose" href={`/api/reports/recu?id=${receipt.id}`}>هبّط الوصل</a>
            <Link className="btn-ghost" href={`/paiements?mois=${mois}&nouveau=1`}>خلّص تلميذ آخر</Link>
          </div>
        </div>
      ) : null}

      {showForm ? (
        <section className="compact-form">
          <h2>خلّص تلميذ</h2>
          {students.length === 0
            ? <p className="muted">ما لقينا حتى تلميذ خاصو يخلّص.</p>
            : <PaymentForm key={`${params.eleve ?? "all"}-${mois}`} students={students} choices={choices} month={month} dueDay={settings.due_day} initialStudent={params.eleve} />}
        </section>
      ) : null}

      {board.paid.length > 0 ? (
        <PaidHero
          levels={board.levels.map((level) => ({ code: level.code, color: level.color, count: board.paid.filter((row) => row.levelId === level.id).length }))}
          total={total}
          reductions={reductions.length}
        />
      ) : null}
      {board.paid.length > 0
        ? <PayCards cards={board.paid.map((row) => toPayCard(row, "paid", month))} mode="paid" month={month} staff admin={profile.role === "admin"} choices={choices} dueDay={settings.due_day} />
        : <p className="muted">باقي ما خلّص حتى واحد فهاد الشهر.</p>}

      {history.length > 0 ? (
        <details className="pb-history">
          <summary>كاع الوصولات ديال {formatMonth(month)} ({history.length})</summary>
          <ul>
            {history.map((payment) => (
              <li key={payment.id} className={payment.voided ? "is-voided" : undefined}>
                <div>
                  <strong>{payment.student}</strong>
                  <small>{payment.receipt} · {formatDay(payment.paidOn)} · {methodLabel(payment.method)}{payment.kind ? <> · <bdi dir="ltr">{PAY_KINDS.find((item) => item.value === payment.kind)?.label}</bdi></> : null}{payment.voided ? " · ملغي" : ""}</small>
                </div>
                <b>{formatDh(payment.amount)}</b>
                <a className="btn-quiet" href={`/api/reports/recu?id=${payment.id}`}>الوصل</a>
                {profile.role === "admin" && !payment.voided ? <VoidPaymentButton paymentId={payment.id} receipt={payment.receipt} /> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
