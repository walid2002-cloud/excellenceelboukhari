"use client";

import { useActionState, useState } from "react";
import { addStudentMonthAction } from "@/lib/actions";
import type { ActionState } from "@/lib/result";

export type AddMonthEnrollment = { id: string; label: string; amount: number; suggested: boolean };

/** Ajouter un mois à un élève : on coche les matières concernées, puis on confirme. */
export function AddMonthButton({
  studentId,
  month,
  monthLabel,
  enrollments,
}: {
  studentId: string;
  month: string;
  monthLabel: string;
  enrollments: AddMonthEnrollment[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(addStudentMonthAction, {} as ActionState);

  if (state.ok) return <span className="pill pill-paid">تزاد ل {monthLabel}</span>;
  if (enrollments.length === 0) return <span className="muted" style={{ fontSize: 12 }}>بلا مادة</span>;

  if (!open) {
    return (
      <button type="button" className="btn-ghost month-add-trigger" onClick={() => setOpen(true)}>
        + زيدو ل {monthLabel}
      </button>
    );
  }

  return (
    <form action={formAction} className="month-add-form">
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="month" value={month} />
      <span className="muted">المواد اللي قرا ف {monthLabel} :</span>
      <div className="month-add-choices">
        {enrollments.map((enrollment) => (
          <label key={enrollment.id} className="month-add-choice">
            <input type="checkbox" name="enrollment_id" value={enrollment.id} defaultChecked={enrollment.suggested} />
            <span>{enrollment.label}</span>
            <em>{enrollment.amount} درهم</em>
          </label>
        ))}
      </div>
      <div className="month-add-actions">
        <button type="submit" className="btn-blue" disabled={pending}>
          {pending ? "…" : "زيد"}
        </button>
        <button type="button" className="btn-quiet" onClick={() => setOpen(false)} disabled={pending}>
          لغي
        </button>
      </div>
      {state.error ? <p className="form-error">{state.error}</p> : null}
    </form>
  );
}
