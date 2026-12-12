import type { MonthKpis } from "@/lib/data";
import { CountUp } from "@/components/count-up";

const intl = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
// Espace insécable « normale » entre les milliers (l'espace fine est trop serrée avec Poppins).
const nf = { format: (value: number) => intl.format(value).replace(/\u202f/g, "\u00a0") };

function Delta({ value, label, tone }: { value: number; label: string; tone: "good-up" | "neutral" }) {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "±";
  const cls =
    tone === "neutral" || value === 0 ? "kpi-delta" : value > 0 ? "kpi-delta kpi-up" : "kpi-delta kpi-down";
  return (
    <p className="kpi-foot">
      <span className={cls}>{sign}{nf.format(Math.abs(Math.round(value)))}</span> vs {label}
    </p>
  );
}

/** Cinq cartes : recettes, salaires, charges, net du centre, élèves payés — comparées au mois précédent. */
function NetBars({ before, now, prevShort, nowShort }: { before: number; now: number; prevShort: string; nowShort: string }) {
  const max = Math.max(Math.abs(before), Math.abs(now), 1);
  const bar = (value: number, label: string, current: boolean) => (
    <div className="kpi-bar-col">
      <div
        className={`kpi-bar${current ? " kpi-bar-now" : ""}${value < 0 ? " kpi-bar-neg" : ""}`}
        style={{ height: `${Math.max(8, Math.round((Math.abs(value) / max) * 100))}%` }}
        title={`${label} : ${nf.format(Math.round(value))} DH`}
      />
      <span className={current ? "kpi-bar-label kpi-bar-label-now" : "kpi-bar-label"}>{label}</span>
    </div>
  );
  return (
    <div className="kpi-bars" aria-hidden="true">
      {bar(before, prevShort, false)}
      {bar(now, nowShort, true)}
    </div>
  );
}

export function DashKpis({
  now,
  before,
  prevLabel,
  prevShort,
  nowShort,
}: {
  now: MonthKpis;
  before: MonthKpis;
  prevLabel: string;
  prevShort: string;
  nowShort: string;
}) {
  const money = (value: number) => (
    <p className="kpi-value"><CountUp value={Math.round(value)} /> <small>DH</small></p>
  );
  return (
    <section className="kpi-grid">
      <article className="kpi-card">
        <p className="kpi-label">Recettes cours</p>
        {money(now.recettes)}
        <Delta value={now.recettes - before.recettes} label={prevLabel} tone="good-up" />
      </article>
      <article className="kpi-card">
        <p className="kpi-label">Salaires profs</p>
        {money(now.salaires)}
        <Delta value={now.salaires - before.salaires} label={prevLabel} tone="neutral" />
      </article>
      <article className="kpi-card">
        <p className="kpi-label">Charges</p>
        {money(now.charges)}
        <Delta value={now.charges - before.charges} label={prevLabel} tone="neutral" />
      </article>
      <article className="kpi-card kpi-highlight">
        <div className="kpi-net-text">
          <p className="kpi-label">Net du centre</p>
          {money(now.net)}
          <Delta value={now.net - before.net} label={prevLabel} tone="good-up" />
        </div>
        <NetBars before={before.net} now={now.net} prevShort={prevShort} nowShort={nowShort} />
      </article>
      <article className="kpi-card">
        <p className="kpi-label">Élèves payés</p>
        <p className="kpi-value"><CountUp value={now.elevesPayes} /></p>
        <Delta value={now.elevesPayes - before.elevesPayes} label={prevLabel} tone="good-up" />
      </article>
    </section>
  );
}
