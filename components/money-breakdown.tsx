import { CountUp } from "@/components/count-up";
import { formatDh } from "@/lib/format";

export type BreakdownLine = { label: string; amount: number };

const SALARY = "#524EFD";
const CHARGES = "#E8A21C";
const NET = "#14A884";
const LOSS = "#FC3A72";

function pct(part: number, whole: number) {
  if (whole <= 0) return "—";
  const value = (part / whole) * 100;
  if (value > 0 && value < 1) return "<1 %";
  return `${Math.round(value)} %`;
}

/** Bilan du mois : net du centre, puis où va l'argent encaissé (salaires, charges détaillées, net). */
export function MoneyBreakdown({
  monthLabel,
  collected,
  salaries,
  charges,
  cashBalance,
}: {
  monthLabel: string;
  collected: number;
  salaries: number;
  charges: BreakdownLine[];
  cashBalance: number;
}) {
  const chargesTotal = charges.reduce((sum, line) => sum + line.amount, 0);
  const net = collected - salaries - chargesTotal;
  const base = Math.max(collected, salaries + chargesTotal, 1);
  const segments = [
    { key: "salaries", value: salaries, color: SALARY, label: "Salaires des profs" },
    { key: "charges", value: chargesTotal, color: CHARGES, label: "Charges" },
    { key: "net", value: Math.max(net, 0), color: NET, label: "Net du centre" },
  ].filter((segment) => segment.value > 0);
  const sortedCharges = [...charges].filter((line) => line.amount > 0).sort((a, b) => b.amount - a.amount);

  return (
    <div className="mb">
      <section className={net >= 0 ? "mb-net" : "mb-net is-loss"}>
        <div>
          <p className="mb-kicker">Net du centre · {monthLabel}</p>
          <p className="mb-net-value">
            {net < 0 ? "− " : ""}
            <CountUp value={Math.abs(Math.round(net))} /> <small>DH</small>
          </p>
          <p className="mb-net-sub">Trésorerie réelle (déjà versé) : {formatDh(cashBalance)}</p>
        </div>
        <div className="mb-net-side">
          <strong>{collected > 0 ? pct(Math.max(net, 0), collected) : "—"}</strong>
          <span>de l&apos;encaissé reste au centre</span>
        </div>
      </section>

      <section className="card mb-flow">
        <p className="mb-kicker mb-kicker-brand">Où va l&apos;argent encaissé</p>
        <p className="mb-total">
          <CountUp value={collected} /> <small>DH encaissés</small>
        </p>

        <div className="mb-bar" role="img" aria-label="Répartition de l'argent encaissé">
          {segments.map((segment, index) => (
            <span
              key={segment.key}
              style={{
                flexGrow: segment.value / base,
                background: segment.color,
                animationDelay: `${150 + index * 120}ms`,
              }}
              title={`${segment.label} : ${formatDh(segment.value)}`}
            />
          ))}
        </div>

        <ul className="mb-lines">
          <li className="mb-line">
            <span className="mb-dot" style={{ background: SALARY }} />
            <span className="mb-label">Salaires des profs</span>
            <span className="mb-amount">− {formatDh(salaries)}</span>
            <span className="mb-pct">{pct(salaries, collected)}</span>
          </li>
          <li className="mb-line">
            <span className="mb-dot" style={{ background: CHARGES }} />
            <span className="mb-label">Charges</span>
            <span className="mb-amount">− {formatDh(chargesTotal)}</span>
            <span className="mb-pct">{pct(chargesTotal, collected)}</span>
          </li>
          {sortedCharges.map((line) => (
            <li key={line.label} className="mb-line mb-sub">
              <span className="mb-dot" />
              <span className="mb-label">{line.label}</span>
              <span className="mb-amount">{formatDh(line.amount)}</span>
              <span className="mb-pct">{pct(line.amount, collected)}</span>
            </li>
          ))}
          <li className="mb-line mb-result">
            <span className="mb-dot" style={{ background: net >= 0 ? NET : LOSS }} />
            <span className="mb-label">{net >= 0 ? "Net du centre" : "Perte du mois"}</span>
            <span className="mb-amount">{net < 0 ? "− " : ""}{formatDh(Math.abs(net))}</span>
            <span className="mb-pct">{net >= 0 ? pct(net, collected) : "—"}</span>
          </li>
        </ul>
      </section>
    </div>
  );
}
