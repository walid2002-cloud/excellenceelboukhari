import Link from "next/link";
import { formatDh, levelLabel } from "@/lib/format";

export type LevelRevenueSlice = {
  id: string;
  code: string;
  name: string;
  color: string;
  students: number;
  collected: number;
  remaining: number;
};

/** Teintes des niveaux, un peu plus soutenues pour rester lisibles sur fond blanc (validées daltonisme). */
const CHART_COLOR: Record<string, string> = {
  "3AC": "#E8A21C",
  TCS: "#14A884",
  "1BAC": "#524EFD",
  "2BAC": "#FC3A72",
};

const SIZE = 220;
const STROKE = 30;
const RADIUS = (SIZE - STROKE) / 2;
const CIRC = 2 * Math.PI * RADIUS;
const GAP = 3; // espace blanc entre deux parts, en pixels le long du cercle

function formatShort(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value).replace(/ | /g, " ");
}

/** Anneau « Recettes par niveau » : argent encaissé ce mois, part de chaque niveau. */
export function LevelRevenueDonut({
  slices,
  monthLabel,
  linkLevels = false,
}: {
  slices: LevelRevenueSlice[];
  monthLabel: string;
  linkLevels?: boolean;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.collected, 0);
  const totalStudents = slices.reduce((sum, slice) => sum + slice.students, 0);
  const drawn = slices.filter((slice) => slice.collected > 0);

  let offset = 0;
  const arcs = drawn.map((slice) => {
    const share = slice.collected / total;
    const length = share * CIRC;
    const visible = Math.max(length - (drawn.length > 1 ? GAP : 0), 1);
    const arc = { slice, share, dash: `${visible} ${CIRC - visible}`, offset: -offset };
    offset += length;
    return arc;
  });

  return (
    <section className="card lrd" aria-labelledby="lrd-title">
      <div className="lrd-head">
        <h2 id="lrd-title">Recettes par niveau</h2>
        <span className="muted">{monthLabel}</span>
      </div>

      <div className="lrd-body">
        <div className="lrd-chart">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`Recettes ${formatDh(total)} réparties par niveau`}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="#efeeff" strokeWidth={STROKE} />
            <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
              {arcs.map(({ slice, share, dash, offset: dashOffset }) => (
                <circle
                  key={slice.id}
                  className="lrd-arc"
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  fill="none"
                  stroke={CHART_COLOR[slice.code] ?? slice.color}
                  strokeWidth={STROKE}
                  strokeDasharray={dash}
                  strokeDashoffset={dashOffset}
                >
                  <title>
                    {`${levelLabel(slice.code)} · ${formatDh(slice.collected)} (${Math.round(share * 100)} %) · ${slice.students} élève${slice.students > 1 ? "s" : ""}`}
                  </title>
                </circle>
              ))}
            </g>
          </svg>
          <div className="lrd-center">
            <span className="lrd-center-label">Recettes</span>
            <strong className="lrd-center-value">{formatShort(total)}</strong>
            <span className="lrd-center-unit">DH</span>
          </div>
        </div>

        <ul className="lrd-legend">
          {slices.map((slice) => {
            const share = total > 0 ? Math.round((slice.collected / total) * 100) : 0;
            const content = (
              <>
                <span className="lrd-swatch" style={{ background: CHART_COLOR[slice.code] ?? slice.color }} aria-hidden="true" />
                <span className="lrd-legend-text">
                  <strong>{levelLabel(slice.code)}</strong>
                  <span className="muted">
                    {slice.students} élève{slice.students > 1 ? "s" : ""}
                    {slice.remaining > 0 ? ` · reste ${formatDh(slice.remaining)}` : ""}
                  </span>
                </span>
                <span className="lrd-legend-value">
                  <strong>{formatDh(slice.collected)}</strong>
                  <span className="muted">{share} %</span>
                </span>
              </>
            );
            return (
              <li key={slice.id}>
                {linkLevels ? (
                  <Link href={`/eleves/niveaux/${slice.id}`} className="lrd-legend-row">{content}</Link>
                ) : (
                  <div className="lrd-legend-row">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <p className="muted lrd-foot">
        {totalStudents} élève{totalStudents > 1 ? "s" : ""} actif{totalStudents > 1 ? "s" : ""} · argent réellement encaissé sur les échéances du mois
      </p>
    </section>
  );
}
