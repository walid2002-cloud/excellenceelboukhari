import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Leaves } from "@/components/chouf-motion";
import { CountUp } from "@/components/count-up";
import { DayDetails } from "@/components/day-details";
import { formatDay } from "@/lib/dates";
import type { DailyOverview } from "@/lib/domain/simple-overview";

const amount = (value: number) => `${value.toLocaleString("fr-FR")} درهم`;

// Montant toujours écrit de gauche à droite : le signe moins reste à gauche du nombre, même en arabe.
const Money = ({ value }: { value: number }) => (
  <span className="ch-money"><bdi dir="ltr"><CountUp value={value} /></bdi> <small>درهم</small></span>
);

/** La journée en trois chiffres : entré, sorti, reste dans la caisse. */
export function TodayCard({ overview, day, yesterday, show = false }: { overview: DailyOverview; day: string; yesterday: boolean; show?: boolean }) {
  const dayName = yesterday ? "البارح" : "اليوم";
  const date = formatDay(day, "ar-MA");
  const { in: entered, out, left } = overview.day;

  return (
    <section className="ch-hero" aria-labelledby="ch-day">
      {show ? <Leaves /> : null}
      <div className="ch-title">
        <h2 id="ch-day">{dayName}</h2>
        <p className="ch-date">{date}</p>
      </div>
      <nav className="ch-switch" aria-label="النهار" data-day={yesterday ? "hier" : "auj"}>
        <Link href="/chouf" scroll={false} aria-current={yesterday ? undefined : "true"}>اليوم</Link>
        <Link href="/chouf?jour=hier" scroll={false} aria-current={yesterday ? "true" : undefined}>البارح</Link>
      </nav>
      <div className="ch-three" key={day}>
        <DayDetails tone="in" title={`شحال دخل ${dayName}`} date={date} action="شوف شكون خلّص" empty="ما خلّص حتى تلميذ فهاد النهار"
          rows={overview.dailyPayments.map(({ name, level, amount: paid }) => ({ label: level ? `${name} · ${level}` : name, detail: amount(paid) }))}
          total={`المجموع: ${amount(entered)}`}
          extra={overview.registrations.length ? {
            title: `التلامذ اللي تسجلو: ${overview.registrations.length}`,
            rows: overview.registrations.map(({ name, level }) => ({ label: name, detail: level })),
          } : undefined}>
          <span className="ch-name"><ArrowDown size={24} strokeWidth={3} aria-hidden="true" /> شحال دخل {dayName}</span>
          <Money value={entered} />
        </DayDetails>
        <DayDetails tone="out" title={`شحال خرج ${dayName}`} date={date} action="شوف المصاريف" empty="ما كاين حتى مصروف فهاد النهار"
          rows={overview.dailyCharges.map(({ label, amount: spent }) => ({ label, detail: amount(spent) }))}
          total={`المجموع: ${amount(out)}`}>
          <span className="ch-name"><ArrowUp size={24} strokeWidth={3} aria-hidden="true" /> شحال خرج {dayName}</span>
          <Money value={out} />
        </DayDetails>
        <div className={`ch-box${left < 0 ? " is-neg" : left > 0 ? " is-pos" : ""}`}>
          <span className="ch-name"><bdi>La Caisse</bdi>: شحال بقات فيها {dayName}</span>
          <Money value={left} />
        </div>
      </div>
    </section>
  );
}
