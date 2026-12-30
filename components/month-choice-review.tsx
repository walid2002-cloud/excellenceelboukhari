"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check } from "lucide-react";
import { confirmMonths } from "@/lib/actions";
import type { MonthReviewRow } from "@/lib/data";
import { formatDay } from "@/lib/dates";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { formatDh } from "@/lib/format";

const num = (month: string) => Number(month.slice(5, 7));

/** Chaque élève entré à la fin du mois, avec son argent : mois 12 ou mois 1. Rien ne change avant « أكّد ». */
export function MonthChoiceReview({ rows, from, to, income, nextIncome, teachers }: {
  rows: MonthReviewRow[];
  from: string;
  to: string;
  income: number;
  nextIncome: number;
  teachers: { name: string; before: number; next: number; byStudent: Record<string, number> }[];
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const choice = (row: MonthReviewRow) => picked[row.id] ?? row.suggested;
  const moving = rows.filter((row) => choice(row) === from);
  const gain = moving.reduce((sum, row) => sum + row.paid, 0);
  const pay = teachers.map((teacher) => ({ ...teacher, plus: moving.reduce((sum, row) => sum + (teacher.byStudent[row.id] ?? 0), 0) })).filter((teacher) => teacher.plus > 0);
  const all = (month: string) => setPicked(Object.fromEntries(rows.map((row) => [row.id, month])));

  const confirm = async () => {
    setFailure("");
    setErrors({});
    setProgress(0);
    const list = rows.map((row) => ({ studentId: row.id, to: choice(row) }));
    const failed: Record<string, string> = {};
    try {
      for (let index = 0; index < list.length; index += 10) {
        const result = await confirmMonths(list.slice(index, index + 10));
        result.errors.forEach((item) => { failed[item.studentId] = item.error; });
        setProgress(Math.min(list.length, index + 10));
      }
    } catch {
      setFailure("الكونيكسيون تقطعات. اللي تأكدو تسجلو، عاود كليكي على أكّد للباقي.");
    }
    setErrors(failed);
    setProgress(null);
    try { sessionStorage.removeItem("ee:overdue-counts"); } catch { /* stockage indisponible */ }
    window.dispatchEvent(new Event("ee:data-changed"));
    router.refresh();
  };

  return (
    <div className="mr">
      <div className="pb-head"><div>
        <h1>فلوس هاد الناس على شمن شهر؟</h1>
        <p>{studentsInDarija(rows.length)} دخلو فآخر الشهر. حنا ختارينا ليك، نتا راجع وبدّل اللي بغيتي، ومن بعد أكّد.</p>
      </div></div>
      <div className="mr-sum">
        <p><small>مدخول شهر {num(from)}</small><strong>{formatDh(income + gain)}</strong><small>دابا {formatDh(income)}</small></p>
        <p><small>مدخول شهر {num(to)}</small><strong>{formatDh(nextIncome - gain)}</strong><small>دابا {formatDh(nextIncome)}</small></p>
        <p><small>المجموع ما كيتبدلش</small><strong>{formatDh(income + nextIncome)}</strong></p>
      </div>
      {pay.length > 0 ? (
        <div className="card mr-pay">
          <h2>الخلصة ديال الأساتذة فشهر {num(from)}</h2>
          <ul>{pay.map((teacher) => <li key={teacher.name}><bdi>{teacher.name}</bdi><span>{formatDh(teacher.before)} ← <b>{formatDh(teacher.before + teacher.plus)}</b></span></li>)}</ul>
        </div>
      ) : null}
      <div className="mr-all">
        <button type="button" className="btn-ghost" onClick={() => setPicked({})}>كيف ما ختارينا</button>
        <button type="button" className="btn-ghost" onClick={() => all(from)}>كلشي شهر {num(from)}</button>
        <button type="button" className="btn-ghost" onClick={() => all(to)}>كلشي شهر {num(to)}</button>
      </div>
      <ul className="mr-list">
        {rows.map((row) => (
          <li key={row.id}>
            <p><strong>{row.name}</strong><small>{row.levelCode} · {formatDay(row.day)} · {row.paid > 0 ? `عطى ${formatDh(row.paid)}` : "مازال ما خلّص"}</small></p>
            <div role="group" aria-label={row.name}>
              {row.choices.map((month) => (
                <button key={month} type="button" aria-pressed={choice(row) === month} disabled={progress !== null} onClick={() => setPicked({ ...picked, [row.id]: month })}>شهر {num(month)}</button>
              ))}
            </div>
            {errors[row.id] ? <em role="alert">{errors[row.id]}</em> : null}
          </li>
        ))}
      </ul>
      {failure ? <p className="form-error" role="alert">{failure}</p> : null}
      <button type="button" className="pb-paid mr-go" onClick={confirm} disabled={progress !== null}>
        <Check size={22} aria-hidden="true" /> {progress === null ? `أكّد ${studentsInDarija(rows.length)}` : `كنسجلو ${progress} / ${rows.length}…`}
      </button>
    </div>
  );
}
