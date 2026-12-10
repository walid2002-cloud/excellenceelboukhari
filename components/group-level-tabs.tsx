"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { StudentSearchList, type StudentRow } from "@/components/student-search-list";
import { formatDh } from "@/lib/format";
import type { LevelRevenueBreakdown } from "@/lib/data";

export function GroupLevelTabs({
  levelId,
  month,
  students,
  canEdit,
  canSeeMoney,
}: {
  levelId: string;
  month: string;
  students: StudentRow[];
  canEdit: boolean;
  canSeeMoney: boolean;
}) {
  const [tab, setTab] = useState<"eleves" | "stats">("eleves");
  const [stats, setStats] = useState<LevelRevenueBreakdown | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const fetchedRef = useRef(false);

  useEffect(() => {
    if (tab !== "stats" || fetchedRef.current) return;
    fetchedRef.current = true;
    let cancelled = false;
    setLoadingStats(true);
    setStatsError(null);
    fetch(`/api/niveaux/${levelId}/stats?mois=${encodeURIComponent(month.slice(0, 7))}`, {
      credentials: "include",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Impossible de charger les statistiques.");
        return (await res.json()) as { breakdown: LevelRevenueBreakdown };
      })
      .then((data) => {
        if (!cancelled) setStats(data.breakdown);
      })
      .catch((err) => {
        fetchedRef.current = false;
        if (!cancelled) setStatsError(err instanceof Error ? err.message : "Erreur de chargement.");
      })
      .finally(() => {
        if (!cancelled) setLoadingStats(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, levelId, month]);

  const paidCount = students.filter((s) => s.paymentStatus === "paid").length;
  const collected = students.reduce((sum, s) => sum + s.paid, 0);

  return (
    <div className="group-tabs-shell">
      <div className="group-tabs-bar" role="tablist" aria-label="Vues du groupe">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "eleves"}
          className={`group-tab-btn${tab === "eleves" ? " is-active" : ""}`}
          onClick={() => setTab("eleves")}
        >
          Élèves <span className="group-tab-count">{students.length}</span>
        </button>
        {canSeeMoney ? (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "stats"}
            className={`group-tab-btn${tab === "stats" ? " is-active" : ""}`}
            onClick={() => setTab("stats")}
          >
            Statistiques
          </button>
        ) : null}
      </div>

      {tab === "eleves" ? (
        <div role="tabpanel">
          {canSeeMoney ? (
            <div className="group-mini-kpis">
              <span><strong>{students.length}</strong> élèves</span>
              <span>·</span>
              <span><strong>{paidCount}</strong> payés</span>
              <span>·</span>
              <span>Encaissé : <strong className="money">{formatDh(collected)}</strong></span>
            </div>
          ) : null}
          <StudentSearchList
            levelId={levelId}
            students={students}
            canEdit={canEdit}
            canSeeMoney={canSeeMoney}
          />
        </div>
      ) : (
        <div role="tabpanel" className="stats-tab-panel">
          {loadingStats ? (
            <div className="skeleton-page" aria-busy="true">
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          ) : statsError ? (
            <p className="form-err">{statsError}</p>
          ) : stats ? (
            <StatsContent stats={stats} />
          ) : null}
        </div>
      )}
    </div>
  );
}

function StatsContent({ stats }: { stats: LevelRevenueBreakdown }) {
  const { singles, packs, totals, kpis, enrollmentRates, offerCounts } = stats;
  const hasStats = singles.length > 0 || packs.length > 0;

  return (
    <>
      <section className="kpi-grid kpi-grid-3" style={{ marginBottom: 14 }}>
        <div className="kpi kpi-blue">
          <p className="kpi-label">Total étudiants</p>
          <p className="kpi-value">{kpis.students}</p>
        </div>
        <div className="kpi kpi-green">
          <p className="kpi-label">Chiffre d&apos;affaires brut</p>
          <p className="kpi-value money">{formatDh(totals.gross)}</p>
        </div>
        <div className="kpi kpi-amber">
          <p className="kpi-label">CA net estimé</p>
          <p className="kpi-value money">{formatDh(totals.net)}</p>
        </div>
      </section>

      <section className="kpi-grid kpi-grid-3" style={{ marginBottom: 14 }}>
        <div className="kpi">
          <p className="kpi-label">Total non payé</p>
          <p className="kpi-value">{kpis.unpaid}</p>
        </div>
        <div className="kpi kpi-rose">
          <p className="kpi-label">Total réductions</p>
          <p className="kpi-value money">{formatDh(kpis.reductions)}</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Part des profs</p>
          <p className="kpi-value money">{formatDh(totals.teacherShare)}</p>
        </div>
      </section>

      {enrollmentRates.length > 0 ? (
        <section className="card synth-card" style={{ marginBottom: 14 }}>
          <h2 className="revenue-title">Taux d&apos;inscription mensuel par matière</h2>
          <div className="table-wrap">
            <table className="revenue-table">
              <thead>
                <tr>
                  <th>Matière</th>
                  <th className="num">Inscrit</th>
                  <th className="num">Non inscrit</th>
                  <th className="num">%</th>
                </tr>
              </thead>
              <tbody>
                {enrollmentRates.map((row) => (
                  <tr key={row.subjectCode}>
                    <td><strong>{row.subjectName}</strong></td>
                    <td className="num">{row.enrolled}</td>
                    <td className="num">{row.notEnrolled}</td>
                    <td className="num"><strong>{Math.round(row.rate * 100)}%</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {offerCounts.length > 0 ? (
        <section className="card synth-card" style={{ marginBottom: 14 }}>
          <h2 className="revenue-title">Nombre d&apos;étudiants par matière</h2>
          <div className="table-wrap">
            <table className="revenue-table">
              <thead>
                <tr>
                  <th>Matière</th>
                  <th className="num">Payé 100%</th>
                  <th className="num">Payé 50%</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {offerCounts.map((row) => (
                  <tr key={row.label} className={row.kind === "pack" ? "revenue-pack-row" : undefined}>
                    <td><strong>{row.label}</strong></td>
                    <td className="num">{row.paidFull}</td>
                    <td className="num">{row.paidHalf}</td>
                    <td className="num"><strong>{row.total}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {hasStats ? (
        <section className="card revenue-card">
          <h2 className="revenue-title">Chiffre d&apos;affaires mensuel par matière</h2>
          <div className="table-wrap">
            <table className="revenue-table">
              <thead>
                <tr>
                  <th>Matière</th>
                  <th className="num">Chiffre d&apos;affaires brut</th>
                  <th className="num">Part du prof</th>
                  <th className="num">Chiffre d&apos;affaires net</th>
                </tr>
              </thead>
              <tbody>
                {singles.map((row) => (
                  <tr key={row.subjectCode}>
                    <td><strong>{row.subjectName}</strong></td>
                    <td className="num money">{formatDh(row.gross)}</td>
                    <td className="num money">{formatDh(row.teacherShare)}</td>
                    <td className="num money">{formatDh(row.net)}</td>
                  </tr>
                ))}
                {packs.map((pack) => (
                  <Fragment key={pack.label}>
                    <tr className="revenue-pack-head">
                      <td colSpan={4}>{pack.label}</td>
                    </tr>
                    {pack.rows.map((sub, index) => (
                      <tr key={`${pack.label}-${sub.subjectCode}`}>
                        <td><strong>{sub.subjectName}</strong></td>
                        {index === 0 ? (
                          <td className="num money revenue-merged" rowSpan={pack.rows.length}>
                            {formatDh(pack.gross)}
                          </td>
                        ) : null}
                        <td className="num money">{formatDh(sub.teacherShare)}</td>
                        {index === 0 ? (
                          <td className="num money revenue-merged" rowSpan={pack.rows.length}>
                            {formatDh(pack.net)}
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr className="revenue-total">
                  <td><strong>Total</strong></td>
                  <td className="num money"><strong>{formatDh(totals.gross)}</strong></td>
                  <td className="num money"><strong>{formatDh(totals.teacherShare)}</strong></td>
                  <td className="num money"><strong>{formatDh(totals.net)}</strong></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
