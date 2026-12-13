"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Trash2 } from "lucide-react";
import { removeStudentMonthAction } from "@/lib/actions";
import type { ActionState } from "@/lib/result";

/** Bouton « Supprimer » : retire le mois choisi à cet élève (il n'était pas là ce mois-ci). */
export function RemoveStudentMonthButton({
  studentId,
  name,
  month,
  monthLabel,
  paid,
}: {
  studentId: string;
  name: string;
  month: string;
  monthLabel: string;
  paid: number;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(removeStudentMonthAction, {} as ActionState);

  if (state.ok) return <span className="pill pill-pending">Supprimé de {monthLabel}</span>;

  if (!open) {
    return (
      <button type="button" className="btn-ghost month-remove-trigger" onClick={() => setOpen(true)}>
        <Trash2 size={15} aria-hidden="true" /> Supprimer
      </button>
    );
  }

  if (paid > 0) {
    return (
      <div className="month-remove-box">
        <span>
          {name} a payé <strong>{paid} DH</strong> en {monthLabel}. Annulez d&apos;abord ce paiement dans sa fiche, puis supprimez.
        </span>
        <div className="month-add-actions">
          <Link className="btn-blue" href={`/eleves/${studentId}`}>Ouvrir la fiche</Link>
          <button type="button" className="btn-quiet" onClick={() => setOpen(false)}>Fermer</button>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} className="month-remove-box">
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="month" value={month} />
      <span>Supprimer {name} de {monthLabel} ?</span>
      <div className="month-add-actions">
        <button type="submit" className="btn-rose" disabled={pending}>{pending ? "…" : "Oui, supprimer"}</button>
        <button type="button" className="btn-quiet" onClick={() => setOpen(false)} disabled={pending}>Non</button>
      </div>
      {state.error ? <p className="form-error">{state.error}</p> : null}
    </form>
  );
}
