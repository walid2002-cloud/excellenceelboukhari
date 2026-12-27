"use client";

import { useActionState, useEffect, useState } from "react";
import { voidPaymentAction } from "@/lib/actions";
import type { ActionState } from "@/lib/result";

/** Annulation d'un encaissement (administrateur) : demande un motif, garde la trace dans le journal. */
export function VoidPaymentButton({ paymentId, receipt }: { paymentId: string; receipt: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(voidPaymentAction, {} as ActionState);
  useEffect(() => {
    if (!state.ok) return;
    try {
      sessionStorage.removeItem("ee:overdue-counts");
    } catch {
      // stockage indisponible
    }
    window.dispatchEvent(new Event("ee:data-changed"));
  }, [state]);

  if (state.ok) return <span className="pill pill-overdue">ملغي</span>;

  if (!open) {
    return (
      <button type="button" className="btn-quiet void-trigger" onClick={() => setOpen(true)}>
        لغي
      </button>
    );
  }

  return (
    <form action={formAction} className="void-form">
      <input type="hidden" name="payment_id" value={paymentId} />
      <input
        name="reason"
        required
        minLength={3}
        autoFocus
        placeholder={`علاش؟ (${receipt})`}
        aria-label={`علاش تلغى الوصل ${receipt}`}
      />
      <button type="submit" className="btn-rose" disabled={pending}>
        {pending ? "…" : "أكّد"}
      </button>
      <button type="button" className="btn-quiet" onClick={() => setOpen(false)} disabled={pending}>
        رجع
      </button>
      {state.error ? <p className="form-error">{state.error}</p> : null}
    </form>
  );
}
