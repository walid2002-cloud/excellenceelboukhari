"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { recordPayment } from "@/lib/actions";
import type { OpenMonth } from "@/lib/data";
import { formatMonth, todayInCasablanca } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import { StateForm, Submit } from "@/components/ui";

/** Encaisser : l'élève, ce qu'il donne. S'il donne moins que son prix, la différence est une réduction. */
export function PaymentForm({ months, initialStudent }: { months: OpenMonth[]; initialStudent?: string }) {
  const [key] = useState(() => crypto.randomUUID());
  const students = useMemo(() => [...new Map(months.map((item) => [item.studentId, `${item.studentName}${item.levelCode ? ` · ${item.levelCode}` : ""}`]))], [months]);
  const [studentId, setStudentId] = useState(students.some(([id]) => id === initialStudent) ? initialStudent! : "");
  const visible = months.filter((item) => item.studentId === studentId);
  const [month, setMonth] = useState("");
  const selected = visible.find((item) => item.month === month) ?? visible[0];
  const [amount, setAmount] = useState<{ key: string; value: string } | null>(null);
  const slot = selected ? `${selected.studentId}:${selected.month}` : "";
  const given = amount?.key === slot ? amount.value : String(selected?.price ?? "");
  const reduction = selected && Number(given) > 0 ? selected.price - Number(given) : 0;
  const anchorRef = useRef<HTMLSpanElement>(null);

  // Venant d'une liste ou d'une fiche : amener le formulaire à l'écran.
  useEffect(() => {
    if (!initialStudent) return;
    const section = anchorRef.current?.closest("section") ?? anchorRef.current;
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [initialStudent]);

  return (
    <StateForm action={recordPayment} className="form-grid">
      <span ref={anchorRef} hidden />
      <input type="hidden" name="idempotency_key" value={key} />
      <label className="field">التلميذ
        <select name="student_id" value={studentId} onChange={(event) => { setStudentId(event.target.value); setMonth(""); }} required>
          <option value="">ختار التلميذ</option>
          {students.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {selected ? (
        <>
          {visible.length > 1 ? (
            <label className="field">الشهر
              <select name="month" value={selected.month} onChange={(event) => setMonth(event.target.value)}>
                {visible.map((item) => <option key={item.month} value={item.month}>{formatMonth(item.month)} · {formatDh(item.price)}</option>)}
              </select>
            </label>
          ) : <input type="hidden" name="month" value={selected.month} />}
          <p className="pb-price"><span>{selected.label} · {formatMonth(selected.month)}</span><strong>{formatDh(selected.price)}</strong></p>
          <div className="form-grid two">
            <label className="field">شحال عطى
              <input name="amount" type="number" inputMode="numeric" min={visible.length ? 1 : 0} max={selected.price} required value={given} onChange={(event) => setAmount({ key: slot, value: event.target.value })} />
            </label>
            <label className="field">النهار
              <input name="paid_on" type="date" defaultValue={todayInCasablanca()} max={todayInCasablanca()} required />
            </label>
            <label className="field">كيفاش
              <select name="method" defaultValue="cash">
                <option value="cash">نقدا</option>
                <option value="transfer">تحويل</option>
                <option value="check">شيك</option>
              </select>
            </label>
            <label className="field">ملاحظة<input name="notes" autoComplete="off" /></label>
          </div>
          {reduction > 0 ? (
            <p className="pb-promo" role="status">ريدكسيون <strong>{formatDh(reduction)}</strong><small>غتسجل عند التلميذ، ومن الشهر الجاي غيولي خاصو يخلّص بهاد الريدكسيون.</small></p>
          ) : null}
          <Submit variant="btn-rose">{reduction > 0 ? "خلّص بالريدكسيون" : "خلّص"}</Submit>
        </>
      ) : null}
    </StateForm>
  );
}
