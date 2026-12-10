"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { recordPayout } from "@/lib/actions";
import { monthInputValue, todayInCasablanca } from "@/lib/dates";
import type { ActionState } from "@/lib/result";

function PaySubmit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-rose pay-teacher-btn" disabled={pending} type="submit">
      {pending ? "…" : label}
    </button>
  );
}

export function MarkTeacherPaidButton({
  teacherId,
  month,
  amount,
  isPaid,
  label = "Payé",
}: {
  teacherId: string;
  month: string;
  amount: number;
  isPaid: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [state, formAction] = useActionState(recordPayout, {} as ActionState);

  useEffect(() => {
    if (!state.ok) return;
    setKey(crypto.randomUUID());
    router.refresh();
  }, [state.ok, router]);

  if (isPaid || amount <= 0) return null;

  return (
    <form action={formAction} className="pay-teacher-form">
      <input type="hidden" name="idempotency_key" value={key} />
      <input type="hidden" name="teacher_id" value={teacherId} />
      <input type="hidden" name="period_month" value={monthInputValue(month)} />
      <input type="hidden" name="amount" value={amount} />
      <input type="hidden" name="paid_on" value={todayInCasablanca()} />
      <input type="hidden" name="notes" value="Marqué payé" />
      <PaySubmit label={label} />
      {state.error ? <span className="form-error" title={state.error}>!</span> : null}
    </form>
  );
}
