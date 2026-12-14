"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Check, Wallet } from "lucide-react";
import { payMonthAction } from "@/lib/actions";
import type { ActionState } from "@/lib/result";

export type QuickPayMonth = { month: string; label: string; remaining: number; past: boolean; dueLabel: string };

function money(value: number) {
  return `${new Intl.NumberFormat("fr-FR").format(value).replace(/ /g, " ")} DH`;
}

function MonthRow({ studentId, item }: { studentId: string; item: QuickPayMonth }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(payMonthAction, {} as ActionState);

  useEffect(() => {
    if (!state.ok) return;
    try {
      sessionStorage.removeItem("ee:overdue-count");
    } catch {
      // stockage indisponible
    }
    window.dispatchEvent(new Event("ee:data-changed"));
  }, [state]);

  if (state.ok) {
    return (
      <div className="qp-row is-done">
        <span className="qp-month">{item.label}</span>
        <span className="qp-done"><Check size={15} aria-hidden="true" /> {state.ok}</span>
        <Link className="qp-receipts" href={`/paiements?eleve=${studentId}`}>Reçus</Link>
      </div>
    );
  }

  return (
    <div className={open ? "qp-row is-open" : "qp-row"}>
      <div className="qp-line">
        <div className="qp-info">
          <span className="qp-month">{item.label}</span>
          <span className={item.past ? "qp-left is-late" : "qp-left"}>reste {money(item.remaining)}</span>
        </div>
        {!open ? (
          <button type="button" className="btn-blue qp-btn" onClick={() => setOpen(true)}>
            <Wallet size={15} aria-hidden="true" /> Encaisser {money(item.remaining)}
          </button>
        ) : null}
      </div>
      {open ? (
        <form action={formAction} className="qp-form">
          <input type="hidden" name="student_id" value={studentId} />
          <input type="hidden" name="month" value={item.month} />
          <div className="qp-choices" role="radiogroup" aria-label="Mode de paiement">
            {[
              ["cash", "Espèces"],
              ["transfer", "Virement"],
              ["check", "Chèque"],
            ].map(([value, label], index) => (
              <label key={value} className="qp-chip">
                <input type="radio" name="method" value={value} defaultChecked={index === 0} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {item.past ? (
            <div className="qp-choices" role="radiogroup" aria-label="Date du paiement">
              <label className="qp-chip">
                <input type="radio" name="date_mode" value="month" defaultChecked />
                <span>Compter dans {item.label} ({item.dueLabel})</span>
              </label>
              <label className="qp-chip">
                <input type="radio" name="date_mode" value="today" />
                <span>Payé aujourd&apos;hui</span>
              </label>
            </div>
          ) : (
            <input type="hidden" name="date_mode" value="today" />
          )}
          <div className="qp-actions">
            <button type="submit" className="btn-blue" disabled={pending}>
              {pending ? "…" : `Confirmer ${money(item.remaining)}`}
            </button>
            <button type="button" className="btn-quiet" onClick={() => setOpen(false)} disabled={pending}>Annuler</button>
          </div>
          {state.error ? <p className="form-error">{state.error}</p> : null}
        </form>
      ) : null}
    </div>
  );
}

/** Encaissement rapide : un bouton par mois non réglé, toutes les matières en une fois. */
export function QuickPayMonths({ studentId, months }: { studentId: string; months: QuickPayMonth[] }) {
  if (months.length === 0) return null;
  return (
    <div className="qp-box">
      <p className="qp-title">À encaisser</p>
      {months.map((item) => <MonthRow key={item.month} studentId={studentId} item={item} />)}
      <Link className="qp-detail" href={`/paiements?eleve=${studentId}&nouveau=1`}>Encaisser un autre montant →</Link>
    </div>
  );
}
