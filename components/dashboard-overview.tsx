import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { DashboardInsights } from "@/components/dashboard-insights";
import type { MoneyTrend } from "@/lib/domain/insights";
import type { MonthKpis } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, shiftMonth } from "@/lib/dates";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { levelLabel } from "@/lib/format";

const Money = ({ value }: { value: number }) => (
  <span className="ch-money"><bdi dir="ltr"><CountUp value={Math.round(value)} /></bdi> <small>درهم</small></span>
);

/** Une case : un titre, un chiffre. Cliquable quand elle mène à une page que le compte peut ouvrir. */
function Box({ tone, title, hint, href, children }: { tone: string; title: string; hint?: string; href?: string; children: React.ReactNode }) {
  const content = (
    <>
      <span className="ch-name">{title}{hint ? <small>{hint}</small> : null}</span>
      {children}
    </>
  );
  return href ? <Link href={href} className={tone}>{content}</Link> : <div className={tone}>{content}</div>;
}

export type DashboardLevel = { id: string; code: string; students: number; collected: number; remaining: number; paidStudents: number; unpaidStudents: number };
export type DashboardPayment = { id: string; student: string; amount: number; paidOn: string; voided: boolean };

/** Tableau de bord en darija : aujourd'hui, le mois, les niveaux, les derniers paiements. */
export function DashboardOverview({ name, month, isCurrentMonth, staff, showOverdue, today, overdue, collected, activeStudents, kpis, levels, trend, recent }: {
  name: string;
  month: string;
  isCurrentMonth: boolean;
  staff: boolean;
  showOverdue: boolean;
  today: number;
  overdue: { toCall: number; students: number; amount: number };
  collected: number;
  activeStudents: number;
  /** Absent pour les comptes qui ne voient ni salaires ni charges. */
  kpis: MonthKpis | null;
  levels: DashboardLevel[];
  trend: MoneyTrend | null;
  recent: DashboardPayment[];
}) {
  const mois = monthInputValue(month);
  const monthHref = (delta: number) => `/?mois=${monthInputValue(shiftMonth(month, delta))}`;
  const payments = staff ? `/paiements?mois=${mois}` : undefined;
  const monthTitle = isCurrentMonth ? "هاد الشهر" : formatMonth(month, "ar-MA");

  return (
    <div className="ch-page ch-dash" dir="rtl" lang="ar-MA">
      <header className="ch-head">
        <h1>السلام <bdi>{name}</bdi> 👋</h1>
        <nav className="ch-months" aria-label="الشهر">
          <Link href={monthHref(-1)} aria-label="الشهر اللي فات"><ChevronRight size={22} aria-hidden="true" /></Link>
          <strong>{formatMonth(month, "ar-MA")}</strong>
          <Link href={monthHref(1)} aria-label="الشهر الجاي"><ChevronLeft size={22} aria-hidden="true" /></Link>
          {isCurrentMonth ? null : <Link href="/" className="ch-now">رجع لهاد الشهر</Link>}
        </nav>
      </header>

      {showOverdue ? (
        <section className="ch-hero" aria-labelledby="d-day">
          <div className="ch-title"><h2 id="d-day">اليوم</h2></div>
          <div className="ch-month ch-split">
            {staff && isCurrentMonth ? <Box tone="ch-in" title="شحال دخل اليوم" href={payments}><Money value={today} /></Box> : null}
            <Box tone="ch-out" title="خاصنا نعيطو ليهم" hint="فايتين 5 أيام وما خلصوش" href="/retards">
              <span className="ch-money"><CountUp value={overdue.toCall} /> <small>{overdue.toCall > 2 && overdue.toCall <= 10 ? "تلامذ" : "تلميذ"}</small></span>
            </Box>
            <Box tone="ch-box" title="شحال باقي ما تخلّص" hint={`عند ${studentsInDarija(overdue.students)}`} href="/retards"><Money value={overdue.amount} /></Box>
          </div>
        </section>
      ) : null}

      <section className="ch-block" aria-labelledby="d-month">
        <div className="ch-title">
          <h2 id="d-month">{monthTitle}</h2>
          <p className="ch-date">{kpis ? `${studentsInDarija(kpis.elevesPayes)} خلصو كلشي` : `${studentsInDarija(activeStudents)} كيقراو دابا`}</p>
        </div>
        {kpis ? (
          <div className="ch-month">
            <Box tone="ch-in" title="ها شحال دخل" href={payments}><Money value={kpis.recettes} /></Box>
            <Box tone="ch-out" title="ها شحال خرج" hint="المصاريف بلا الخلصات" href={`/charges?mois=${mois}`}><Money value={kpis.charges} /></Box>
            <Box tone="ch-pay" title="خلصة الأساتذة" hint="كاملين" href={`/professeurs?mois=${mois}`}><Money value={kpis.salaires} /></Box>
            <Box tone={kpis.net < 0 ? "ch-win-box ch-out" : "ch-win-box"} title="ها شحال بقا للسنتر"><Money value={kpis.net} /></Box>
          </div>
        ) : (
          <div className="ch-month"><Box tone="ch-in" title="ها شحال دخل" href={payments}><Money value={collected} /></Box></div>
        )}
      </section>

      {trend ? <DashboardInsights month={month} trend={trend} levels={levels} staff={staff} /> : null}

      {levels.length > 0 ? (
        <section className="ch-block" aria-labelledby="d-levels">
          <div className="ch-title"><h2 id="d-levels">كل مستوى شحال خلّص</h2></div>
          <ul className="ch-lines">
            {levels.map((level) => {
              const line = (
                <>
                  <span><strong>{levelLabel(level.code, "ar")}</strong><small>{studentsInDarija(level.students)}</small></span>
                  <span className="is-end">
                    <span className="t-in"><Money value={level.collected} /></span>
                    <small className={level.remaining > 0 ? "t-out" : undefined}>
                      {level.remaining > 0 ? `باقي ${level.remaining.toLocaleString("fr-FR")} درهم` : "ما باقي والو"}
                    </small>
                  </span>
                  {level.collected + level.remaining > 0 ? (
                    <span className="sc-meter" aria-hidden="true"><i style={{ width: `${(level.collected / (level.collected + level.remaining)) * 100}%` }} /></span>
                  ) : null}
                </>
              );
              return <li key={level.id}>{staff ? <Link href={`/eleves/niveaux/${level.id}?mois=${mois}`}>{line}</Link> : <div>{line}</div>}</li>;
            })}
          </ul>
        </section>
      ) : null}

      <section className="ch-block" aria-labelledby="d-recent">
        <div className="ch-title ch-title-link">
          <h2 id="d-recent">آخر اللي خلصو</h2>
          {payments ? <Link href={payments}>شوف كلشي</Link> : null}
        </div>
        {recent.length === 0 ? <p className="ch-date">ما خلّص حتى واحد فهاد الشهر.</p> : (
          <ul className="ch-lines">
            {recent.map((payment) => (
              <li key={payment.id}>
                <div>
                  <span><strong><bdi>{payment.student}</bdi></strong><small>{formatDay(payment.paidOn, "ar-MA")}{payment.voided ? " · ملغي" : ""}</small></span>
                  <span className={payment.voided ? "is-end is-void" : "is-end t-in"}><Money value={payment.amount} /></span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
