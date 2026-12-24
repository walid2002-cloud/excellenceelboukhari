"use client";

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

  if (state.ok) return <span className="pill pill-pending">تمسح من {monthLabel}</span>;

  if (!open) {
    return (
      <button type="button" className="btn-ghost month-remove-trigger" onClick={() => setOpen(true)}>
        <Trash2 size={15} aria-hidden="true" /> مسح
      </button>
    );
  }

  return (
    <form action={formAction} className="month-remove-box">
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="month" value={month} />
      {paid > 0 ? <input type="hidden" name="with_payments" value="1" /> : null}
      <span>
        مسح {name} ديال {monthLabel} ?
        {paid > 0 ? (
          <>
            {" "}الخلاص ديالو <strong>{paid} درهم</strong> ديال {monthLabel} غيتحيد حتى هو (كيبقى فالأرشيف).
          </>
        ) : null}
      </span>
      <div className="month-add-actions">
        <button type="submit" className="btn-rose" disabled={pending}>{pending ? "…" : paid > 0 ? "آه، مسح الشهر والخلاص" : "آه، مسحو"}</button>
        <button type="button" className="btn-quiet" onClick={() => setOpen(false)} disabled={pending}>لا</button>
      </div>
      {state.error ? <p className="form-error">{state.error}</p> : null}
    </form>
  );
}
