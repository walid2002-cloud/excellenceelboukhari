"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { cancelFutureStudentChange } from "@/lib/actions";
import { formatMonth } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import type { FutureStudentChange } from "@/lib/data";
import type { ActionState } from "@/lib/result";

function formatChangeSentence(change: FutureStudentChange): string {
  const monthLabel = formatMonth(change.effectiveMonth);
  const { addedSubjects, removedSubjects, planLabel } = change;

  if (removedSubjects.length === 1 && addedSubjects.length === 0) {
    return `${removedSubjects[0]} sera retirée à partir de ${monthLabel}`;
  }
  if (addedSubjects.length === 1 && removedSubjects.length === 0) {
    return `${addedSubjects[0]} sera ajoutée à partir de ${monthLabel}`;
  }
  const parts: string[] = [];
  if (addedSubjects.length > 0) {
    parts.push(`Ajout de ${addedSubjects.join(", ")}`);
  }
  if (removedSubjects.length > 0) {
    parts.push(`Retrait de ${removedSubjects.join(", ")}`);
  }
  if (parts.length > 0) {
    return `${parts.join(" · ")} à partir de ${monthLabel}`;
  }
  return `${planLabel} à partir de ${monthLabel}`;
}

export function FutureChangesCard({
  studentId,
  changes,
  canEdit,
  canSeeMoney,
  embedded = false,
}: {
  studentId: string;
  changes: FutureStudentChange[];
  canEdit: boolean;
  canSeeMoney: boolean;
  embedded?: boolean;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    cancelFutureStudentChange,
    {},
  );

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  if (changes.length === 0) return null;

  return (
    <div className={embedded ? "sf-future-embedded" : "sf-card sf-future-card"}>
      <p className="sf-future-title">Changements programmés</p>
      <div className="sf-future-list">
        {changes.map((change) => (
          <div key={change.effectiveMonth} className="sf-future-row">
            <div className="sf-future-text">
              <p className="sf-future-sentence">{formatChangeSentence(change)}</p>
              {canSeeMoney ? (
                <p className="sf-future-meta">
                  Nouveau montant mensuel : {formatDh(change.monthlyTotal)} / mois
                </p>
              ) : null}
            </div>
            {canEdit ? (
              <form action={formAction}>
                <input type="hidden" name="student_id" value={studentId} />
                <input type="hidden" name="effective_month" value={change.effectiveMonth} />
                <button type="submit" className="sf-btn-cancel-change" disabled={pending}>
                  {pending ? "Annulation…" : "Annuler ce changement"}
                </button>
              </form>
            ) : null}
          </div>
        ))}
      </div>
      {state.error ? <p className="form-err">{state.error}</p> : null}
    </div>
  );
}
