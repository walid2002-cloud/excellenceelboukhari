"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export type SalaryPlace = { label: string; group: string | null; students: number; amount: number };
export type SalaryCard = { id: string; name: string; amount: number; students: number; places: SalaryPlace[] };

const intl = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf = (value: number) => intl.format(Math.round(value)).replace(/ /g, " ");

/** Salaires du mois : une carte par prof ; un clic ouvre le détail par niveau / matière / groupe. */
export function SalariesGrid({ title, mois, teachers }: { title: string; mois: string; teachers: SalaryCard[] }) {
  const rows = [...teachers].filter((teacher) => teacher.amount > 0).sort((a, b) => b.amount - a.amount);
  const total = rows.reduce((sum, teacher) => sum + teacher.amount, 0);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((teacher) => teacher.id === openId) ?? null;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <section className="sal-wrap">
      <div className="sal-head">
        <h2 className="sal-title">{title}</h2>
        <div className="sal-head-right">
          <strong className="sal-total">{nf(total)}&nbsp;DH</strong>
          <a className="sal-pdf" href={`/api/reports/professeur?mois=${mois}`}>Toutes les fiches (PDF)</a>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="muted">Aucun salaire calculé pour ce mois.</p>
      ) : (
        <div className="sal-grid">
          {rows.map((teacher) => (
            <button key={teacher.id} type="button" className="sal-card" onClick={() => setOpenId(teacher.id)}>
              <span className="sal-name">{teacher.name}</span>
              <strong className="sal-amount">{nf(teacher.amount)}&nbsp;DH</strong>
              <span className="sal-students">{teacher.students} élève{teacher.students > 1 ? "s" : ""}</span>
            </button>
          ))}
        </div>
      )}
      <p className="sal-hint">Touchez un prof pour voir le détail de ses élèves.</p>

      {open ? (
        <div className="sa-backdrop" role="presentation" onClick={() => setOpenId(null)}>
          <div className="card sal-dialog" role="dialog" aria-modal="true" aria-label={open.name} onClick={(event) => event.stopPropagation()}>
            <div className="sal-dialog-head">
              <div>
                <h2>{open.name}</h2>
                <p className="muted">{open.students} élève{open.students > 1 ? "s" : ""} · {nf(open.amount)}&nbsp;DH</p>
              </div>
              <button type="button" className="sal-close" onClick={() => setOpenId(null)} aria-label="Fermer">×</button>
            </div>
            <div className="sal-places">
              {open.places.map((place) => (
                <div key={`${place.label}|${place.group ?? ""}`} className="sal-place">
                  <div className="sal-place-info">
                    <strong>{place.label}</strong>
                    {place.group ? <span className="muted">{place.group}</span> : null}
                  </div>
                  <div className="sal-place-nums">
                    <span className="sal-place-count">{place.students} élève{place.students > 1 ? "s" : ""}</span>
                    <strong>{nf(place.amount)}&nbsp;DH</strong>
                  </div>
                </div>
              ))}
            </div>
            <div className="sal-dialog-actions">
              <a className="btn-quiet" href={`/api/reports/professeur?id=${open.id}&mois=${mois}&vue=salaire`}>Fiche PDF</a>
              <Link className="btn-blue" href={`/professeurs/${open.id}?mois=${mois}`}>Voir la liste des élèves</Link>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
