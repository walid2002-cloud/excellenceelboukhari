"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { recordPayout } from "@/lib/actions";
import { monthInputValue, todayInCasablanca } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import type { Locale, Messages } from "@/lib/i18n/core";
import type { ActionState } from "@/lib/result";

function ConfirmButtons({ m, onCancel }: { m: Messages["salaries"]; onCancel: () => void }) {
  const { pending } = useFormStatus();
  return (
    <div className="spay-actions">
      <button className="btn-blue" disabled={pending} type="submit">{pending ? "…" : m.confirmYes}</button>
      <button className="btn-quiet" disabled={pending} type="button" onClick={onCancel}>{m.confirmNo}</button>
    </div>
  );
}

/** Paie un prof en deux temps : le bouton montre le montant, puis on confirme. */
export function MarkTeacherPaidButton({
  teacherId,
  month,
  amount,
  m,
  locale,
}: {
  teacherId: string;
  month: string;
  amount: number;
  m: Messages["salaries"];
  locale: Locale;
}) {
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
        {m.pay} {formatDh(amount, locale)}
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
      <p><strong>{m.confirmAsk} {formatDh(amount, locale)} ?</strong></p>
      <ConfirmButtons m={m} onCancel={() => setAsking(false)} />
      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
    </form>
  );
}
