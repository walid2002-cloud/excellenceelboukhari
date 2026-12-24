import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import { CashSplitDonut } from "@/components/cash-split-donut";
import { CountUp } from "@/components/count-up";
import { TeacherSalaryChart } from "@/components/teacher-salary-chart";
import { requireRoles } from "@/lib/auth";
import { getCaisse } from "@/lib/data";
import { formatDay } from "@/lib/dates";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { isStaff } from "@/lib/roles";

export const metadata: Metadata = { title: "الصندوق" };

export default async function CaissePage() {
  const [{ supabase, profile }, locale] = await Promise.all([requireRoles(["admin", "associate"]), getLocale()]);
  const { today, period, salaries } = await getCaisse(supabase);
  const m = getMessages(locale).caisse;
  const tag = localeTag(locale);
  const amount = (value: number) => <bdi><CountUp value={value} /> <small>درهم</small></bdi>;

  const entriesCard = (
    <>
      <span className="today-icon" aria-hidden="true"><ArrowDownLeft size={20} /></span>
      <span className="today-text">
        <span className="today-label">{m.in}</span>
        <strong>{amount(today.entrees)}</strong>
        <span className="today-sub">{m.inHint}</span>
      </span>
    </>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{m.title}</h1>
          <p className="lead">{m.lead}</p>
        </div>
      </div>

      <section aria-labelledby="caisse-today">
        <header className="caisse-head">
          <h2 id="caisse-today">{m.today}</h2>
          <span className="muted">{formatDay(period.to, tag)}</span>
        </header>
        <div className="today-strip caisse-today">
          {isStaff(profile.role) ? (
            <Link href="/paiements" className="today-card today-ok">{entriesCard}</Link>
          ) : (
            <div className="today-card today-ok">{entriesCard}</div>
          )}
          <Link href="/charges" className="today-card today-warn">
            <span className="today-icon" aria-hidden="true"><ArrowUpRight size={20} /></span>
            <span className="today-text">
              <span className="today-label">{m.out}</span>
              <strong>{amount(today.sorties)}</strong>
              <span className="today-sub">{m.outHint}</span>
            </span>
          </Link>
          <div className={today.reste < 0 ? "today-card today-danger caisse-left" : "today-card today-ok caisse-left"}>
            <span className="today-icon" aria-hidden="true"><Wallet size={20} /></span>
            <span className="today-text">
              <span className="today-label">{m.left}</span>
              <strong className={today.reste < 0 ? "caisse-neg" : "caisse-pos"}>{amount(today.reste)}</strong>
              <span className="today-sub">{m.leftHint}</span>
            </span>
          </div>
        </div>
      </section>

      <section aria-labelledby="caisse-period">
        <header className="caisse-head">
          <h2 id="caisse-period">{m.period}</h2>
          <span className="muted">{formatDay(period.from, tag)} – {formatDay(period.to, tag)}</span>
        </header>
        <div className="kpi-grid caisse-kpis">
          <article className="kpi-card kpi-highlight">
            <div className="kpi-net-text">
              <p className="kpi-label">{m.box}</p>
              <p className="kpi-value">{amount(period.caisse)}</p>
              <p className="kpi-foot">{m.boxHint}</p>
            </div>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">{m.profit}</p>
            <p className={period.benefice < 0 ? "kpi-value kpi-down" : "kpi-value kpi-up"}>{amount(period.benefice)}</p>
            <p className="kpi-foot">{m.profitHint}</p>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">{m.students}</p>
            <p className="kpi-value"><CountUp value={period.elevesPayes} /></p>
            <p className="kpi-foot">{m.studentsHint}</p>
          </article>
        </div>

        <TeacherSalaryChart
          salaries={salaries}
          total={period.salaires}
          labels={{ title: m.salaries, hint: m.salariesHint, none: m.salariesNone, unassigned: m.salariesUnassigned }}
        />

        <CashSplitDonut
          title={m.split}
          centerLabel={m.in}
          total={period.entrees}
          slices={[
            { key: "salaries", label: m.salaries, value: period.salaires, color: "#524EFD" },
            { key: "charges", label: m.charges, value: period.sorties, color: "#E8A21C" },
            { key: "profit", label: m.profit, value: period.benefice, color: "#14A884" },
          ]}
        />
      </section>
    </>
  );
}
