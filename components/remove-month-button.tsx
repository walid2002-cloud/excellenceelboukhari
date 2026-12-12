"use client";

import { useActionState, useState } from "react";
import { removeUnpaidStartMonthAction } from "@/lib/actions";
import type { ActionState } from "@/lib/result";

/** Retirer un mois impayé facturé par erreur (premier mois de l'inscription, sans paiement). */
export function RemoveMonthButton({ studentId, month, label }: { studentId: string; month: string; label: string }) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(removeUnpaidStartMonthAction, {} as ActionState);

  if (state.ok) return <span className="pill pill-paid">Retiré</span>;

  if (!confirming) {
    return (
      <button type="button" className="btn-quiet remove-month-trigger" onClick={() => setConfirming(true)}>
        Retirer ce mois
      </button>
    );
  }

  return (
    <form action={formAction} className="remove-month-form">
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="month" value={month} />
      <span className="muted">Retirer {label} (facturé par erreur) ?</span>
      <button type="submit" className="btn-rose" disabled={pending}>
        {pending ? "…" : "Oui, retirer"}
      </button>
      <button type="button" className="btn-quiet" onClick={() => setConfirming(false)} disabled={pending}>
        Non
      </button>
      {state.error ? <p className="form-error">{state.error}</p> : null}
    </form>
  );
}
