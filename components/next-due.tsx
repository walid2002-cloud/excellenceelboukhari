"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowLeftRight, CalendarClock } from "lucide-react";
import { changeNextDue, changePaidMonth } from "@/lib/actions";
import { formatDay, formatMonth, monthEnd, todayInCasablanca } from "@/lib/dates";
import type { NextDue as Next } from "@/lib/domain/next-due";
import { formatDh } from "@/lib/format";
import type { Bills } from "@/components/pay-panel";

const num = (month: string) => Number(month.slice(5, 7));
function changed(router: ReturnType<typeof useRouter>) {
  try { sessionStorage.removeItem("ee:overdue-counts"); } catch { /* stockage indisponible */ }
  window.dispatchEvent(new Event("ee:data-changed"));
  router.refresh();
}

/** « Il revient payer le … », modifiable par l'administrateur. */
export function NextDueDate({ studentId, next, admin }: { studentId: string; next: Next; admin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const late = next.date < todayInCasablanca();
  return (
    <div className={late ? "nd is-late" : "nd"}>
      <CalendarClock size={20} aria-hidden="true" />
      <p><small>{late ? "كان خاصو يخلّص نهار" : "غيعاود يخلّص نهار"}</small><strong>{formatDay(next.date)}</strong><small>على شهر {num(next.month)}</small></p>
      {admin && !open ? <button type="button" className="nd-edit" onClick={() => setOpen(true)}>بدّل التاريخ</button> : null}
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
