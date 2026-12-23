"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { InView } from "@/components/in-view";
import { MarkTeacherPaidButton } from "@/components/mark-teacher-paid";
import { monthInputValue } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import type { Locale, Messages } from "@/lib/i18n/core";

export type SalaryPlace = { label: string; group: string | null; students: number; amount: number };
export type SalaryCard = {
  id: string;
  name: string;
  students: number;
  /** Salaire si tous ses élèves paient. */
  calculated: number;
  /** Salaire dû aujourd'hui (élèves ayant payé). */
  payable: number;
  paid: number;
  remaining: number;
  /** Salaire déjà saisi dans les charges du mois, à vérifier avant de payer. */
  inCharges: number;
  places: SalaryPlace[];
};

const RING = 2 * Math.PI * 36;

/** Salaires du mois : une seule carte par prof, avec le reste, le paiement et le détail. */
export function SalaryBoard({
  teachers,
  month,
  canPay,
  locale,
  m,
}: {
  teachers: SalaryCard[];
  month: string;
  canPay: boolean;
  locale: Locale;
  m: Messages["salaries"];
}) {
  const mois = monthInputValue(month);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = teachers.find((teacher) => teacher.id === openId) ?? null;
  const dh = (value: number) => formatDh(value, locale);
  const number = (value: number) => <bdi>{new Intl.NumberFormat("fr-FR").format(value).replace(/\u202f/g, "\u00a0")}</bdi>;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const byName = (a: SalaryCard, b: SalaryCard) => a.name.localeCompare(b.name, locale === "ar" ? "ar" : "fr");
  const sections = [
    { id: "due", title: m.sectionDue, rows: teachers.filter((t) => t.remaining > 0).sort((a, b) => b.remaining - a.remaining || byName(a, b)) },
    { id: "paid", title: m.sectionPaid, rows: teachers.filter((t) => t.remaining <= 0 && t.paid > 0).sort(byName) },
    { id: "wait", title: m.sectionWait, rows: teachers.filter((t) => t.remaining <= 0 && t.paid <= 0).sort(byName) },
  ].filter((section) => section.rows.length > 0);

  return (
    <>
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`sb-${section.id}`}>
          <h2 id={`sb-${section.id}`} className="tf-title">{section.title}</h2>
          <div className="tf-grid">
            {section.rows.map((teacher) => {
              const progress = teacher.remaining <= 0 && teacher.paid > 0
                ? 100
                : teacher.payable > 0 ? Math.floor((Math.min(teacher.paid, teacher.payable) / teacher.payable) * 100) : 0;
              const chargesNote = teacher.inCharges > 0 ? `${dh(teacher.inCharges)} ${m.inCharges}` : undefined;
              const extra = teacher.paid - teacher.calculated;
              return (
                <InView key={`${teacher.id}-${mois}`} className="card tf-card">
                  <header className="tf-head">
                    <div className="tf-head-text">
                      <h3>{teacher.name.trim()}</h3>
                      <div className="tf-tags"><span className="tf-tag">{teacher.students} {m.studentsWord}</span></div>
                    </div>
                    <div className={progress === 100 ? "tf-ring is-full" : "tf-ring"} role="img" aria-label={`${m.paidOut} ${progress} %`}>
                      <svg viewBox="0 0 82 82" aria-hidden="true">
                        <circle className="tf-ring-bg" cx="41" cy="41" r="36" />
                        {progress > 0 ? <circle className="tf-ring-on" cx="41" cy="41" r="36" strokeDasharray={`${(progress / 100) * RING} ${RING}`} /> : null}
                      </svg>
                      <strong aria-hidden="true">{progress}%</strong>
                    </div>
                  </header>

                  <dl className="tf-nums sb-nums">
                    <div><dt>{m.salary}</dt><dd>{number(teacher.payable)} <small>DH</small></dd></div>
                    <div className="tf-good"><dt>{m.paidOut}</dt><dd>{number(teacher.paid)} <small>DH</small></dd></div>
                    <div className={teacher.remaining > 0 ? "tf-bad" : undefined}><dt>{m.left}</dt><dd>{number(teacher.remaining)} <small>DH</small></dd></div>
                  </dl>

                  {teacher.calculated > teacher.payable ? (
                    <p className="sb-note">+ {dh(teacher.calculated - teacher.payable)} {m.whenStudentsPay}</p>
                  ) : null}
                  {chargesNote ? <p className="sb-alert"><AlertTriangle size={18} aria-hidden="true" /> {chargesNote}</p> : null}
                  {extra > 0 ? <p className="sb-alert"><AlertTriangle size={18} aria-hidden="true" /> {dh(extra)} {m.overpaid}</p> : null}

                  <div className="sb-actions">
                    {canPay && teacher.remaining > 0 ? (
                      <MarkTeacherPaidButton teacherId={teacher.id} month={month} amount={teacher.remaining} m={m} locale={locale} />
                    ) : null}
                    {section.id === "paid" ? <span className="tf-done"><CheckCircle2 size={20} aria-hidden="true" /> {m.done}</span> : null}
                    <button type="button" className="btn-quiet" onClick={() => setOpenId(teacher.id)}>{m.detail}</button>
                  </div>
                </InView>
              );
            })}
          </div>
        </section>
      ))}

      {open ? (
        <div className="sa-backdrop" role="presentation" onClick={() => setOpenId(null)}>
          <div className="card sal-dialog" role="dialog" aria-modal="true" aria-label={open.name} onClick={(event) => event.stopPropagation()}>
            <div className="sal-dialog-head">
              <div>
                <h2>{open.name}</h2>
                <p className="muted">{open.students} {m.studentsWord} · {dh(open.calculated)}</p>
              </div>
              <button type="button" className="sal-close" onClick={() => setOpenId(null)} aria-label={m.close} autoFocus>×</button>
            </div>
            <div className="sal-places">
              {open.places.map((place) => (
                <div key={`${place.label}|${place.group ?? ""}`} className="sal-place">
                  <div className="sal-place-info">
                    <strong>{place.label}</strong>
                    {place.group ? <span className="muted">{place.group}</span> : null}
                  </div>
                  <div className="sal-place-nums">
                    <span className="sal-place-count">{place.students} {m.studentsWord}</span>
                    <strong>{dh(place.amount)}</strong>
                  </div>
                </div>
              ))}
            </div>
            <div className="sal-dialog-actions">
              <a className="btn-quiet" href={`/api/reports/professeur?id=${open.id}&mois=${mois}&vue=salaire`}>{m.sheetPdf}</a>
              <Link className="btn-blue" href={`/professeurs/${open.id}?mois=${mois}`}>{m.studentList}</Link>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
