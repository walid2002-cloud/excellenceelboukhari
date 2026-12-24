import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";

export type CashSlice = { key: string; label: string; value: number; color: string };

const SIZE = 220;
const STROKE = 30;
const RADIUS = (SIZE - STROKE) / 2;
const CIRC = 2 * Math.PI * RADIUS;
const GAP = 3;
const DRAW_MS = 1200; // tour complet de l'anneau

/** Anneau « Où va l'argent » : répartition des entrées, même style que « Recettes par niveau ». */
export function CashSplitDonut({
  title,
  centerLabel,
  total,
  slices,
}: {
  title: string;
  centerLabel: string;
  total: number;
  slices: CashSlice[];
}) {
  const drawn = slices.filter((slice) => slice.value > 0);
  // En cas de perte, les dépenses dépassent les entrées : l'anneau représente alors les dépenses.
  const base = drawn.reduce((sum, slice) => sum + slice.value, 0);

  let offset = 0;
  const arcs = drawn.map((slice) => {
    const length = (slice.value / base) * CIRC;
    const visible = Math.max(length - (drawn.length > 1 ? GAP : 0), 1);
    const arc = { slice, dash: `${visible} ${CIRC - visible}`, offset: -offset, start: offset / CIRC, share: length / CIRC };
    offset += length;
    return arc;
  });

  return (
    <section className="card lrd" aria-labelledby="cash-split-title">
      <div className="lrd-head">
        <h2 id="cash-split-title">{title}</h2>
      </div>
      <InView className="lrd-body caisse-split">
        <div className="lrd-chart" aria-hidden="true">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="#efeeff" strokeWidth={STROKE} />
            <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
              {arcs.map(({ slice, dash, offset: dashOffset, start, share }) => (
                <circle
                  key={slice.key}
                  className="lrd-arc"
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={STROKE}
                  strokeDasharray={dash}
                  strokeDashoffset={dashOffset}
                  style={{ animationDelay: `${Math.round(start * DRAW_MS)}ms`, animationDuration: `${Math.round(share * DRAW_MS)}ms` }}
                />
              ))}
            </g>
          </svg>
          <div className="lrd-center">
            <span className="lrd-center-label">{centerLabel}</span>
            <strong className="lrd-center-value"><CountUp value={total} duration={1300} whenVisible /></strong>
            <span className="lrd-center-unit">درهم</span>
          </div>
        </div>
        <ul className="lrd-legend">
          {slices.map((slice) => {
            const share = base > 0 ? Math.round((Math.max(0, slice.value) / base) * 100) : 0;
            return (
              <li key={slice.key} className="caisse-slice">
                <div className="lrd-legend-row">
                  <span className="lrd-swatch" style={{ background: slice.color }} aria-hidden="true" />
                  <span className="lrd-legend-text"><strong>{slice.label}</strong></span>
                  <span className="lrd-legend-value">
                    <strong><bdi><CountUp value={slice.value} duration={1300} whenVisible /> درهم</bdi></strong>
                    <span className="muted">{share} %</span>
                  </span>
                </div>
                <span className="caisse-bar" aria-hidden="true"><span style={{ width: `${share}%`, background: slice.color }} /></span>
              </li>
            );
          })}
        </ul>
      </InView>
    </section>
  );
}
