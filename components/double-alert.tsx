"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { keepOneStudent } from "@/lib/actions";
import type { DoubleStudent } from "@/lib/domain/doubles";
import { formatDay } from "@/lib/dates";
import { formatDh, levelLabel } from "@/lib/format";
import type { ActionState } from "@/lib/result";

/** Un élève inscrit plusieurs fois : un seul bouton annule l'argent compté en trop. */
export function DoubleAlert({ doubles }: { doubles: DoubleStudent[] }) {
  const [state, action, pending] = useActionState(keepOneStudent, {} as ActionState);
  const [asked, setAsked] = useState<string | null>(null);
  if (doubles.length === 0 && !state.ok) return null;
  return (
    <section className="dbl" aria-label="تلامذ مقيدين كثر من مرة">
      {state.ok ? <p className="dbl-ok" role="status"><CheckCircle2 size={22} aria-hidden="true" /> {state.ok}</p> : null}
      {doubles.map((item) => {
        const key = `${item.keepId}|${item.paidOn}|${item.amount}`;
        return (
          <form key={key} action={action} className="dbl-item">
            <input type="hidden" name="keep_id" value={item.keepId} />
            <input type="hidden" name="paid_on" value={item.paidOn} />
            <input type="hidden" name="amount" value={item.amount} />
            <AlertTriangle size={28} aria-hidden="true" />
            <div>
              <strong><bdi>{item.name}</bdi> مقيد {item.times} ديال المرات</strong>
              <p>{levelLabel(item.levelCode)} · {formatDh(item.amount)} · {formatDay(item.paidOn)}. الزايد: <b>{formatDh(item.extra)}</b></p>
            </div>
            {/* Deux « key » différentes : sinon le premier clic enverrait déjà le formulaire. */}
            {asked === key ? (
              <div key="confirm" className="dbl-act">
                <button type="submit" className="btn-rose" disabled={pending}>{pending ? "…" : `آه، نقص ${formatDh(item.extra)}`}</button>
                <button type="button" className="btn-quiet" disabled={pending} onClick={() => setAsked(null)}>لا</button>
              </div>
            ) : (
              <div key="ask" className="dbl-act"><button type="button" className="btn-blue" onClick={() => setAsked(key)}>خليه غير مرة وحدة</button></div>
            )}
          </form>
        );
      })}
      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
    </section>
  );
}
