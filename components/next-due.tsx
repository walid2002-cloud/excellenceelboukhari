"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowLeftRight, CalendarClock } from "lucide-react";
import { changeNextDue, changePaidMonth } from "@/lib/actions";
import { formatDay, formatMonth, monthEnd, todayInCasablanca } from "@/lib/dates";
import { daysInDarija, nextPayMonths, payState, type NextDue as Next, type PayState } from "@/lib/domain/next-due";
import { dueDayOf } from "@/lib/domain/pay-kind";
import { formatDh } from "@/lib/format";
import type { Bills } from "@/components/pay-panel";

const num = (month: string) => Number(month.slice(5, 7));
export function changed(router: ReturnType<typeof useRouter>) {
  try { sessionStorage.removeItem("ee:overdue-counts"); } catch { /* stockage indisponible */ }
  window.dispatchEvent(new Event("ee:data-changed"));
  router.refresh();
}

const left = ({ tone, days }: PayState) => (days === 0 ? "اليوم" : tone === "late" ? `معطّل ${daysInDarija(days)}` : `باقي ${daysInDarija(days)}`);

/** Devant chaque élève : quand il revient payer. Rouge : en retard ; jaune : cette semaine ; vert : tranquille. */
export function NextPayTag({ next }: { next: Next }) {
  const state = payState(next.date, todayInCasablanca());
  return (
    <span className={`np is-${state.tone}`}>
      <i aria-hidden="true" />
      <span>{state.tone === "late" ? "خاصو يخلّص من" : "غيعاود يخلّص"} <b>{formatDay(next.date)}</b></span>
      <em>{left(state)}</em>
    </span>
  );
}

/** « Dans quel mois il revient payer ? » : deux gros boutons. */
export function NextPayPick({ studentId, next, onDone }: { studentId: string; next: Next; onDone?: () => void }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [picked, setPicked] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <div className="wh-pick" role="group" aria-label="امتى غيعاود يخلّص؟">
        {nextPayMonths(next, todayInCasablanca()).map((month) => {
          const date = dueDayOf(month, next.dueDay);
          const on = next.date.slice(0, 7) === month.slice(0, 7);
          return (
            <button key={month} type="button" aria-pressed={on} aria-busy={pending && picked === month} disabled={pending} onClick={() => {
              if (next.date === date) return onDone?.();
              setPicked(month);
              setError("");
              start(async () => {
                const result = await changeNextDue({ studentId, month: next.month, date }).catch(() => ({ error: "الكونيكسيون تقطعات. عاود." }));
                if (result.error) return setError(result.error);
                onDone?.();
                changed(router);
              });
            }}><b>شهر {num(month)}</b><small>{formatDay(on ? next.date : date)}</small></button>
          );
        })}
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </>
  );
}

/** « Il revient payer le … », modifiable par l'administrateur. */
export function NextDueDate({ studentId, next, admin }: { studentId: string; next: Next; admin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const state = payState(next.date, todayInCasablanca());
  return (
    <div className={`nd is-${state.tone}`}>
      <CalendarClock size={26} aria-hidden="true" />
      <p><small>{state.tone === "late" ? "كان خاصو يخلّص نهار" : "غيعاود يخلّص نهار"}</small><strong>{formatDay(next.date)}</strong><small>على شهر {num(next.month)} · {left(state)}</small></p>
      {admin && !open ? <button type="button" className="nd-edit" onClick={() => setOpen(true)}>بدّل التاريخ</button> : null}
      {open ? <NextPayPick studentId={studentId} next={next} onDone={() => setOpen(false)} /> : null}
      {open ? (
        <form onSubmit={(event) => {
          event.preventDefault();
          const date = String(new FormData(event.currentTarget).get("date"));
          setError("");
          start(async () => {
            const result = await changeNextDue({ studentId, month: next.month, date }).catch(() => ({ error: "الكونيكسيون تقطعات. عاود." }));
            if (result.error) return setError(result.error);
            setOpen(false);
            changed(router);
          });
        }}>
          <input type="date" name="date" defaultValue={next.date} required aria-label="امتى غيعاود يخلّص" />
          <button type="submit" className="btn-blue" disabled={pending}>{pending ? "…" : "سجّل"}</button>
          <button type="button" className="btn-ghost" onClick={() => setOpen(false)} disabled={pending}>لغي</button>
        </form>
      ) : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </div>
  );
}

/** « Ses 200 DH comptent sur le mois 12 » : l'administrateur peut choisir un autre mois. */
export function PaidMonths({ studentId, bills, choices, enrolledOn }: { studentId: string; bills: Bills; choices: string[]; enrolledOn: string }) {
  const router = useRouter();
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState("");
  const [free, setFree] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const paid = bills.filter((row) => row.paid > 0);
  if (paid.length === 0) return null;
  return (
    <div className="pm">
      {paid.map((row) => (
        <div key={row.month} className="pm-row">
          <p><b>{formatDh(row.paid)}</b> محسوبة على <b>شهر {num(row.month)}</b></p>
          {from !== row.month ? (
            <button type="button" className="nd-edit" onClick={() => {
              setFrom(row.month); setTo(""); setError("");
              // Venu en fin de mois : le mois quitté n'est normalement pas dû.
              setFree(enrolledOn >= `${row.month.slice(0, 8)}20` && enrolledOn <= monthEnd(row.month));
            }}><ArrowLeftRight size={16} aria-hidden="true" /> بدّل الشهر</button>
          ) : (
            <div className="pm-pick">
              <div className="pp-months">
                {choices.filter((month) => month !== row.month).map((month) => {
                  const taken = paid.some((other) => other.month === month);
                  return <button key={month} type="button" aria-pressed={to === month} disabled={taken} onClick={() => setTo(month)}><b>{num(month)}</b><small>{taken ? "مخلّص" : formatMonth(month).split(" ")[0]}</small></button>;
                })}
              </div>
              {to > row.month ? (
                <label className="pm-free"><input type="checkbox" checked={free} onChange={(event) => setFree(event.target.checked)} /> شهر {num(row.month)} ما خاصوش يخلصو</label>
              ) : null}
              <button type="button" className="btn-blue" disabled={!to || pending} onClick={() => start(async () => {
                setError("");
                const result = await changePaidMonth({ studentId, from: row.month, to, free: to > row.month && free }).catch(() => ({ error: "الكونيكسيون تقطعات. عاود." }));
                if (result.error) return setError(result.error);
                setFrom(null);
                changed(router);
              })}>{pending ? "…" : to ? `حسبها على شهر ${num(to)}` : "ختار الشهر"}</button>
              <button type="button" className="btn-ghost" onClick={() => setFrom(null)} disabled={pending}>لغي</button>
              {error ? <p className="form-error" role="alert">{error}</p> : null}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
