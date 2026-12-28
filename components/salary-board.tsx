"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileDown } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { CancelPayoutButton, MarkTeacherPaidButton } from "@/components/mark-teacher-paid";
import { formatDay, monthInputValue } from "@/lib/dates";
import { formatDh } from "@/lib/format";

export type SalaryPlace = { label: string; group: string | null; students: number; amount: number };
export type SalaryCard = {
  id: string;
  name: string;
  students: number;
  /** Salaire dû aujourd'hui (élèves ayant payé). */
  payable: number;
  /** Déjà donné : versements + salaires saisis dans les charges du mois. */
  given: number;
  /** Partie de `given` saisie dans les charges. */
  inCharges: number;
  /** Versements du mois, annulables en cas d'erreur. */
  payouts: { id: string; amount: number; paidOn: string }[];
  places: SalaryPlace[];
  /** Mêmes chiffres que la page de consultation ; absent pour un mois à venir. */
  money: { revenue: number; salary: number; gain: number; isOwner: boolean } | null;
};

/** Salaires du mois : une ligne par prof, avec un seul bouton pour dire qu'il est payé. */
export function SalaryBoard({ teachers, month, canPay }: { teachers: SalaryCard[]; month: string; canPay: boolean }) {
  const mois = monthInputValue(month);
  const left = (teacher: SalaryCard) => Math.max(0, teacher.payable - teacher.given);
  const rows = [...teachers].sort((a, b) => left(b) - left(a) || a.name.localeCompare(b.name));

  return (
    <ul className="sp">
      {rows.map((teacher, index) => {
        const rest = left(teacher);
        const extra = teacher.given - teacher.payable;
        const done = rest === 0 && teacher.given > 0;
        return (
          <li key={`${teacher.id}-${mois}`} className={done ? "card is-done" : "card"} style={{ animationDelay: `${Math.min(index, 10) * 60}ms` }}>
            <div className="sp-who">
              <h2><bdi>{teacher.name.trim()}</bdi></h2>
              <span>{teacher.students} تلميذ</span>
            </div>
            <div className="sp-sum">
              {teacher.money ? null : (
                <>
                  <span>الخلصة ديالو</span>
                  <strong><CountUp value={teacher.payable} whenVisible /> <small>درهم</small></strong>
                </>
              )}
              {teacher.given > 0 && !done ? <span>خدا {formatDh(teacher.given)}</span> : null}
            </div>
            <div className="sp-act">
              {done ? (
                <span className="sp-ok"><CheckCircle2 size={26} aria-hidden="true" /> تخلّص</span>
              ) : rest === 0 ? (
                <span className="sp-wait">التلامذ ديالو مازال ما خلصو</span>
              ) : canPay ? (
                <MarkTeacherPaidButton teacherId={teacher.id} month={month} amount={rest} />
              ) : (
                <span className="sp-wait">باقي ليه {formatDh(rest)}</span>
              )}
            </div>
            {teacher.money ? (
              <dl className="sp-money">
                <div className="is-in"><dt>شحال دخّل لـ Centre</dt><dd><CountUp value={teacher.money.revenue} whenVisible /> <small>درهم</small></dd></div>
                <div className="is-pay"><dt>الخلصة ديالو</dt><dd><CountUp value={teacher.money.salary} whenVisible /> <small>درهم</small></dd></div>
                <div className={teacher.money.gain < 0 ? "is-loss" : "is-win"}><dt>{teacher.money.isOwner ? "كامل ليك (100٪)" : "شحال بقا لـ Centre"}</dt><dd><CountUp value={teacher.money.gain} whenVisible /> <small>درهم</small></dd></div>
              </dl>
            ) : null}
            {extra > 0 ? <p className="sb-alert"><AlertTriangle size={18} aria-hidden="true" /> خدا كثر من الخلصة ديالو بـ {formatDh(extra)}. شوف واش صحيح.</p> : null}
            <a className="sp-pdf" href={`/api/reports/professeur?id=${teacher.id}&mois=${mois}`} download>
              <FileDown size={22} aria-hidden="true" /> هبّط PDF ديال الأستاذ
            </a>
            <details className="sp-more">
              <summary>التفاصيل</summary>
              {teacher.places.map((place) => (
                <p key={`${place.label}|${place.group ?? ""}`}><span>{place.label} · {place.students} تلميذ</span><b>{formatDh(place.amount)}</b></p>
              ))}
              {teacher.inCharges > 0 ? <p><span>مسجلة فالمصاريف</span><b>{formatDh(teacher.inCharges)}</b></p> : null}
              {teacher.payouts.map((payout) => (
                <div key={payout.id} className="sp-paid">
                  <p><span>خدا نهار {formatDay(payout.paidOn)}</span><b>{formatDh(payout.amount)}</b></p>
                  {canPay ? <CancelPayoutButton payoutId={payout.id} amount={payout.amount} /> : null}
                </div>
              ))}
              <div>
                <Link className="btn-quiet" href={`/professeurs/${teacher.id}?mois=${mois}`}>لائحة التلامذ</Link>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
