"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { recordPayout, voidPayoutAction } from "@/lib/actions";
import { monthInputValue, todayInCasablanca } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import type { ActionState } from "@/lib/result";

function ConfirmButtons({ onCancel, yes = "آه، تخلّص" }: { onCancel: () => void; yes?: string }) {
  const { pending } = useFormStatus();
  return (
    <div className="spay-actions">
      <button className="btn-blue" disabled={pending} type="submit">{pending ? "…" : yes}</button>
      <button className="btn-quiet" disabled={pending} type="button" onClick={onCancel}>لا</button>
    </div>
  );
}

/** Paie un prof en deux temps : le bouton montre le montant, puis on confirme. */
export function MarkTeacherPaidButton({ teacherId, month, amount }: { teacherId: string; month: string; amount: number }) {
  const router = useRouter();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [asking, setAsking] = useState(false);
  const [state, formAction] = useActionState(recordPayout, {} as ActionState);

  // Dépend de `state` et non de `state.ok` : deux paiements de suite renvoient le même texte.
  useEffect(() => {
    if (!state.ok) return;
    setKey(crypto.randomUUID());
    setAsking(false);
    router.refresh();
  }, [state, router]);

  if (amount <= 0) return null;
  if (!asking) {
    return (
      <button type="button" className="btn-blue spay-open" onClick={() => setAsking(true)}>
        خلّص {formatDh(amount)}
      </button>
    );
  }
  return (
    <form action={formAction} className="spay-confirm">
      <input type="hidden" name="idempotency_key" value={key} />
      <input type="hidden" name="teacher_id" value={teacherId} />
      <input type="hidden" name="period_month" value={monthInputValue(month)} />
      <input type="hidden" name="amount" value={amount} />
      <input type="hidden" name="paid_on" value={todayInCasablanca()} />
      <input type="hidden" name="notes" value="Marqué payé" />
      <p><strong>عطيتيه {formatDh(amount)}؟</strong></p>
      <ConfirmButtons onCancel={() => setAsking(false)} />
      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
    </form>
  );
}

/** Annule un versement noté par erreur ; il reste dans l'historique de la base. */
export function CancelPayoutButton({ payoutId, amount }: { payoutId: string; amount: number }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [state, formAction] = useActionState(voidPayoutAction, {} as ActionState);
  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state, router]);

  if (!asking) return <button type="button" className="btn-quiet" onClick={() => setAsking(true)}>لغي، كليكيت بالغلط</button>;
  return (
    <form action={formAction} className="spay-confirm">
      <input type="hidden" name="payout_id" value={payoutId} />
      <input type="hidden" name="reason" value="Payé par erreur" />
      <p><strong>متأكد ما عطيتيهش {formatDh(amount)}؟</strong></p>
      <ConfirmButtons yes="آه، لغيها" onCancel={() => setAsking(false)} />
      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
    </form>
  );
}
