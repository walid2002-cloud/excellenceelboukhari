import Link from "next/link";
import { AlertCircle, ThumbsUp, TrendingDown, TrendingUp } from "lucide-react";
import type { DashboardLevel } from "@/components/dashboard-overview";
import { Columns, PaidRing } from "@/components/simple-charts";
import { formatMonth, monthInputValue } from "@/lib/dates";
import type { MoneyTrend } from "@/lib/domain/insights";
import { formatDh, levelLabel } from "@/lib/format";

const monthName = (month: string) => formatMonth(month).replace(/\s*\d{4}$/, "");

/** Le mois en dessins et en phrases courtes, pour comprendre sans lire de tableau. */
export function DashboardInsights({ month, trend, levels, staff }: { month: string; trend: MoneyTrend; levels: DashboardLevel[]; staff: boolean }) {
  const collected = trend.weeks.reduce((sum, week) => sum + week.amount, 0);
  const paid = levels.reduce((sum, level) => sum + level.paidStudents, 0);
  const unpaid = levels.reduce((sum, level) => sum + level.unpaidStudents, 0);
  const late = [...levels].sort((a, b) => b.remaining - a.remaining)[0];
  const best = trend.weeks.reduce((top, week) => (week.amount > top.amount ? week : top));
  const change = collected - trend.previousAmount;

  return (
    <>
      <section className="ch-block" aria-labelledby="d-know">
        <div className="ch-title"><h2 id="d-know">شنو خاصك تعرف</h2></div>
        <ul className="sc-tips">
          {trend.previousAmount > 0 ? (
            <li className={change < 0 ? "is-bad" : "is-good"}>
              {change < 0 ? <TrendingDown size={30} aria-hidden="true" /> : <TrendingUp size={30} aria-hidden="true" />}
              <p>
                <strong>{change === 0 ? "دخل نفس الشي بحال الشهر اللي قبل" : `دخل ${change > 0 ? "كثر" : "قل"} من الشهر اللي قبل بـ ${formatDh(Math.abs(change))}`}</strong>
                {trend.untilDay ? <small>حسبنا من نهار 1 حتى لنهار {trend.untilDay} فالشهرين بجوج.</small> : null}
              </p>
            </li>
          ) : null}
          {late && late.remaining > 0 ? (
            <li className="is-bad">
              <AlertCircle size={30} aria-hidden="true" />
              <p><strong>{levelLabel(late.code)}: باقي فيهم {formatDh(late.remaining)}</strong><small>هادا هو المستوى اللي باقي فيه كثر.</small></p>
              {staff ? <Link href={`/eleves/niveaux/${late.id}?mois=${monthInputValue(month)}`}>شوف شكون</Link> : null}
            </li>
          ) : paid > 0 ? (
            <li className="is-good"><ThumbsUp size={30} aria-hidden="true" /><p><strong>كلشي خلّص هاد الشهر. مزيان!</strong></p></li>
          ) : null}
          {best.amount > 0 ? (
            <li><TrendingUp size={30} aria-hidden="true" /><p><strong>الفلوس دخلو كثر من نهار {best.from} حتى لنهار {best.to}</strong><small>{formatDh(best.amount)}</small></p></li>
          ) : null}
        </ul>
      </section>

      <div className="sc-pair">
        {paid + unpaid > 0 ? (
          <section className="ch-block" aria-labelledby="d-ring">
            <div className="ch-title"><h2 id="d-ring">شحال من تلميذ خلّص</h2></div>
            <PaidRing paid={paid} unpaid={unpaid} />
          </section>
        ) : null}
        {collected > 0 ? (
          <section className="ch-block" aria-labelledby="d-weeks">
            <div className="ch-title"><h2 id="d-weeks">فوقاش دخلو الفلوس</h2><p className="ch-date">بالدرهم. العمود الطويل = فلوس كثر.</p></div>
            <Columns bars={trend.weeks.map((week) => ({ key: String(week.from), label: `من ${week.from} ل ${week.to}`, value: week.amount, strong: week === best }))} />
          </section>
        ) : null}
      </div>

      {trend.months.length > 1 ? (
        <section className="ch-block" aria-labelledby="d-months">
          <div className="ch-title"><h2 id="d-months">كل شهر شحال دخل</h2><p className="ch-date">بالدرهم. كليكي على شهر باش تشوفو.</p></div>
          <Columns bars={trend.months.map((item) => ({ key: item.month, label: monthName(item.month), value: item.amount, href: `/?mois=${monthInputValue(item.month)}`, strong: item.month === month }))} />
        </section>
      ) : null}
    </>
  );
}
