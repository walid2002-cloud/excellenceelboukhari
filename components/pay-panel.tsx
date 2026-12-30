"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { payChosen, type PayNowResult } from "@/lib/actions";
import { formatDay, formatMonth, todayInCasablanca } from "@/lib/dates";
import { defaultNextDue, keepsRest, PAY_CHOICES, proposedAmount, type PayKind } from "@/lib/domain/pay-kind";
import { formatDh } from "@/lib/format";
import { useWorkingMonth } from "@/components/working-month";

export type Bills = { month: string; left: number; paid: number }[];
const num = (month: string) => Number(month.slice(5, 7));

/**
 * Tout ce que l'administrateur choisit pour un paiement : sur quel mois, quoi (Mois, 10 jours…), combien,
 * et quand l'élève revient payer. Les champs portent les noms lus par le serveur.
 */
export function PayFields({ monthly, bills, choices, dueDay = 5, month, onMonth, children }: {
  /** Prix normal d'un mois. */
  monthly: number;
  bills: Bills;
  choices: string[];
  dueDay?: number;
  month: string;
  onMonth?: (month: string) => void;
  children?: React.ReactNode;
}) {
  const today = todayInCasablanca();
  const [kind, setKind] = useState<PayKind>("mois");
  const [typed, setTyped] = useState<{ slot: string; value: string } | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [nextTyped, setNextTyped] = useState<{ slot: string; value: string } | null>(null);
  const [key] = useState(() => crypto.randomUUID());
  const bill = bills.find((row) => row.month === month);
  const price = bill ? bill.left : monthly;
  const slot = `${month}:${kind}:${price}`;
  const proposed = proposedAmount(kind, price);
  const amount = typed?.slot === slot ? typed.value : proposed === null ? "" : String(proposed);
  const usual = defaultNextDue({ kind: Number(amount) >= price && price > 0 ? "mois" : kind, month, paidOn, dueDay });
  const nextSlot = `${slot}:${paidOn}:${Number(amount) >= price}`;
  const next = nextTyped?.slot === nextSlot ? nextTyped.value : usual;
  const gap = price - Number(amount || 0);
  const rest = gap > 0 && Number(amount) > 0 && keepsRest(kind, month, next);
  return (
    <div className="pp">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="idempotency_key" value={key} />
      <fieldset>
        <legend>الفلوس على شمن شهر؟</legend>
        <div className="pp-months">
          {choices.map((item) => {
            const settled = bills.some((row) => row.month === item && row.left === 0 && row.paid > 0);
            return (
              <button key={item} type="button" aria-pressed={item === month} disabled={settled || !onMonth} onClick={() => onMonth?.(item)} title={formatMonth(item)}>
                <b>{num(item)}</b><small>{settled ? "مخلّص" : formatMonth(item).split(" ")[0]}</small>
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend>شنو خلّص؟</legend>
        <div className="pp-kinds" dir="ltr">
          {PAY_CHOICES.map((item) => (
            <button key={item.value} type="button" aria-pressed={kind === item.value} onClick={() => setKind(item.value)}>{item.label}</button>
          ))}
        </div>
      </fieldset>
      <div className="pp-row">
        <label className="field">شحال عطى؟ (درهم)
          <input name="amount" type="number" inputMode="numeric" min={1} max={price} required value={amount} placeholder="كتب المبلغ" onChange={(event) => setTyped({ slot, value: event.target.value })} />
        </label>
        <label className="field">امتى غيعاود يخلّص؟
          <input name="next_due" type="date" required value={next} onChange={(event) => setNextTyped({ slot: nextSlot, value: event.target.value })} />
        </label>
      </div>
      <details className="pp-more">
        <summary>نهار الخلاص وكيفاش</summary>
        <div className="pp-row">
          <label className="field">نهار الخلاص<input name="paid_on" type="date" max={today} required value={paidOn} onChange={(event) => setPaidOn(event.target.value)} /></label>
          <label className="field">كيفاش
            <select name="method" defaultValue="cash"><option value="cash">نقدا</option><option value="transfer">تحويل</option><option value="check">شيك</option></select>
          </label>
          <label className="field">ملاحظة<input name="notes" autoComplete="off" maxLength={200} /></label>
        </div>
      </details>
      <p className="pp-say" role="status">
        {Number(amount) > 0 ? <>
          <strong>{formatDh(Number(amount))}</strong> غتحسب على <strong>شهر {num(month)}</strong>.{" "}
          {rest ? <>غيبقى ليه {formatDh(gap)} نهار {formatDay(next)}.</>
            : gap > 0 && kind === "mois" ? <>ريدكسيون {formatDh(gap)}، غتبقى حتى الشهور الجايين.</>
              : <>شهر {num(month)} مخلّص، وغيعاود يخلّص نهار {formatDay(next)}.</>}
        </> : <>الثمن ديال الشهر {formatDh(price)}. كتب شحال عطى.</>}
      </p>
      {children}
    </div>
  );
}

/** Mois proposé : celui de la page s'il reste à payer, sinon le premier mois pas soldé, sinon le suivant. */
export function firstOpen(bills: Bills, choices: string[], wanted: string): string {
  const settled = (month: string) => bills.some((row) => row.month === month && row.left === 0 && row.paid > 0);
  if (choices.includes(wanted) && !settled(wanted)) return wanted;
  return bills.find((row) => row.left > 0 && choices.includes(row.month))?.month ?? choices.find((month) => month > wanted && !settled(month)) ?? wanted;
}

/** Encaisser un élève sans quitter la page. */
export function PayPanel({ studentId, monthly, bills, choices, wanted, dueDay, onDone, onClose }: {
  studentId: string;
  monthly: number;
  bills: Bills;
  choices: string[];
  /** Mois demandé en premier. */
  wanted?: string;
  dueDay?: number;
  onDone: (result: Exclude<PayNowResult, { error: string }>) => void;
  onClose?: () => void;
}) {
  const working = useWorkingMonth();
  const [month, setMonth] = useState(() => firstOpen(bills, choices, wanted ?? working));
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form className="pp-form" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      data.set("student_id", studentId);
      setError("");
      start(async () => {
        try {
          const result = await payChosen(data);
          if ("error" in result) return setError(result.error);
          onDone(result);
        } catch {
          setError("الكونيكسيون تقطعات. عاود حل الصفحة وشوف واش تسجل.");
        }
      });
    }}>
      <PayFields monthly={monthly} bills={bills} choices={choices} dueDay={dueDay} month={month} onMonth={setMonth}>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="pp-go">
          <button type="submit" className="pb-paid" disabled={pending}><Check size={20} aria-hidden="true" /> {pending ? "كنسجلو…" : "خلّص"}</button>
          {onClose ? <button type="button" className="btn-ghost" onClick={onClose} disabled={pending}>لغي</button> : null}
        </div>
      </PayFields>
    </form>
  );
}
