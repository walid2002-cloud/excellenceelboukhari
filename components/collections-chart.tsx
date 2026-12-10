"use client";

import { useMemo, useState } from "react";
import { formatDh } from "@/lib/format";

export type CollectionsPoint = {
  month: string;
  label: string;
  collected: number;
};

const RANGES = [
  { value: 1, label: "1 mois" },
  { value: 3, label: "3 mois" },
  { value: 6, label: "6 mois" },
  { value: 12, label: "12 mois" },
] as const;

type Range = (typeof RANGES)[number]["value"];

type Bucket = { key: string; label: string; collected: number };

function monthIndex(month: string) {
  return Number(month.slice(5, 7));
}

function yearOf(month: string) {
  return month.slice(0, 4);
}

/** Regroupe : 1 = mois courant, 3 = trimestres, 6 = semestres, 12 = 12 mois. */
function groupSeries(series: CollectionsPoint[], range: Range, focusMonth?: string): Bucket[] {
  const year = yearOf(series[0]?.month ?? currentFallback());

  if (range === 1) {
    const target = focusMonth ?? series[series.length - 1]?.month;
    const point = series.find((item) => item.month === target) ?? series[series.length - 1];
    if (!point) return [];
    return [{ key: point.month, label: point.label, collected: point.collected }];
  }

  if (range === 3) {
    const quarters = [
      { key: "T1", label: "Jan–Mar", months: [1, 2, 3] },
      { key: "T2", label: "Avr–Juin", months: [4, 5, 6] },
      { key: "T3", label: "Juil–Sep", months: [7, 8, 9] },
      { key: "T4", label: "Oct–Déc", months: [10, 11, 12] },
    ];
    return quarters.map((quarter) => ({
      key: `${year}-${quarter.key}`,
      label: `${quarter.label} ${year.slice(2)}`,
      collected: series
        .filter((point) => quarter.months.includes(monthIndex(point.month)))
        .reduce((sum, point) => sum + point.collected, 0),
    }));
  }

  if (range === 6) {
    return [
      {
        key: `${year}-S1`,
        label: `Jan–Juin ${year.slice(2)}`,
        collected: series
          .filter((point) => monthIndex(point.month) <= 6)
          .reduce((sum, point) => sum + point.collected, 0),
      },
      {
        key: `${year}-S2`,
        label: `Juil–Déc ${year.slice(2)}`,
        collected: series
          .filter((point) => monthIndex(point.month) >= 7)
          .reduce((sum, point) => sum + point.collected, 0),
      },
    ];
  }

  // 12 mois = un diagramme par mois (janvier → décembre)
  return series.map((point) => ({
    key: point.month,
    label: point.label,
    collected: point.collected,
  }));
}

function currentFallback() {
  return "2026-01-01";
}

export function CollectionsChart({
  series,
  focusMonth,
}: {
  series: CollectionsPoint[];
  focusMonth?: string;
}) {
  const [range, setRange] = useState<Range>(12);
  const points = useMemo(() => groupSeries(series, range, focusMonth), [series, range, focusMonth]);
  const max = Math.max(1, ...points.map((point) => point.collected));
  const total = points.reduce((sum, point) => sum + point.collected, 0);

  return (
    <section className="card collections-chart">
      <div className="chart-head">
        <div>
          <h2 style={{ margin: 0 }}>Encaissements du centre</h2>
          <p className="muted chart-total">
            Total : <strong>{formatDh(total)}</strong>
          </p>
        </div>
        <div className="chart-filters" role="group" aria-label="Période du diagramme">
          {RANGES.map((item) => (
            <button
              key={item.value}
              type="button"
              className={range === item.value ? "tab active" : "tab"}
              onClick={() => setRange(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-bars" role="img" aria-label="Diagramme des encaissements regroupés">
        {points.map((point) => {
          const height = Math.max(4, Math.round((point.collected / max) * 110));
          return (
            <div key={point.key} className="chart-col">
              <span className="chart-amount">{point.collected > 0 ? formatDh(point.collected) : "0"}</span>
              <div className="chart-bar-track">
                <div className="chart-bar" style={{ height }} title={formatDh(point.collected)} />
              </div>
              <span className="chart-label">{point.label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
