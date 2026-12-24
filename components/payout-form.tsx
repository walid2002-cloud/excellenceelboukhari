"use client";

import { useState } from "react";
import { recordPayout } from "@/lib/actions";
import { monthInputValue, todayInCasablanca } from "@/lib/dates";
import { StateForm, Submit } from "@/components/ui";

export function PayoutForm({
  teachers,
  month,
}: {
  teachers: { id: string; full_name: string }[];
  month: string;
}) {
  const [key] = useState(() => crypto.randomUUID());
  return (
    <StateForm action={recordPayout} className="form-grid two">
      <input type="hidden" name="idempotency_key" value={key} />
      <label className="field">الأستاذ
        <select name="teacher_id">{teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>)}</select>
      </label>
      <label className="field">الشهر<input type="month" name="period_month" defaultValue={monthInputValue(month)} required /></label>
      <label className="field">شحال<input type="number" name="amount" min={1} required /></label>
      <label className="field">النهار<input type="date" name="paid_on" defaultValue={todayInCasablanca()} required /></label>
      <label className="field">ملاحظة<input name="notes" /></label>
      <Submit variant="btn-rose">عطيه الخلصة</Submit>
    </StateForm>
  );
}
