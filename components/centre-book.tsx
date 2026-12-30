"use client";

import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarX, Check, ChevronLeft, ChevronRight, Phone, Search, X } from "lucide-react";
import { Face } from "@/components/centre-photo";
import { KeepFresh } from "@/components/keep-fresh";
import { markAbsent, markPaid, type Result } from "@/lib/centre-actions";
import type { Access } from "@/lib/centres";
import { plainName, type CentreStudent } from "@/lib/domain/centres";
import { phoneToTelHref } from "@/lib/domain/teachers";

const LOST: Result = { error: "ما تسجلش. شوف الأنترنيت وعاود." };
/** Ce que l'écran reçoit : jamais un prix. */
export type PaidView = { id: string; pack: boolean; /** « 30/12 » */ on: string };
export type MonthView = { paid: PaidView[]; absences: { id: string; days: number[] }[]; /** Un seul prix : pas de PACK. */ single: boolean };
export type Step = { label: string; previous: string; next: string | null };

export const timesInDarija = (count: number): string => (count === 1 ? "مرة وحدة" : count === 2 ? "جوج مرات" : count <= 10 ? `${count} مرات` : `${count} مرة`);

export function PaidChip({ paid, single }: { paid?: PaidView; single: boolean }) {
  if (!paid) return <em className="ct-chip is-unpaid"><X size={15} aria-hidden="true" /> ما خلصش</em>;
  return <em className={paid.pack ? "ct-chip is-pack" : `ct-chip ${single ? "is-pack" : "is-solo"}`}><Check size={15} aria-hidden="true" /> خلّص{paid.pack ? " PACK" : single ? "" : " SANS PACK"}</em>;
}

function Stepper({ step, name, children }: { step: Step; name: string; children?: ReactNode }) {
  return (
    <div className="ct-step">
      <Link href={step.previous} scroll={false} aria-label={`${name} اللي قبل`}><ChevronRight aria-hidden="true" /></Link>
      <strong>{step.label}{children}</strong>
      {step.next ? <Link href={step.next} scroll={false} aria-label={`${name} اللي من بعد`}><ChevronLeft aria-hidden="true" /></Link> : <span aria-hidden="true" />}
    </div>
  );
}

function SearchBox({ query, onChange }: { query: string; onChange: (query: string) => void }) {
  return (
    <label className="ct-search">
      <Search size={22} aria-hidden="true" />
      <input type="search" value={query} onChange={(event) => onChange(event.target.value)} placeholder="قلّب على تلميذ" aria-label="قلّب على تلميذ" autoComplete="off" />
    </label>
  );
}

function PayRow({ access, student, base, month, single, paid, onDone }: { access: Access; student: CentreStudent; base: string; month: string; single: boolean; paid?: PaidView; onDone: (result: Result) => void }) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [shown, setShown] = useOptimistic<PaidView | undefined>(paid);
  const [sure, setSure] = useState(false);
  const save = (choice: "pack" | "solo" | null) => {
    if (saving) return;
    setSure(false);
    startSaving(async () => {
      setShown(choice ? { id: student.id, pack: choice === "pack", on: "" } : undefined);
      const result = await markPaid(access, student.id, month, choice).catch(() => LOST);
      onDone(result);
      if (result.ok) router.refresh();
    });
  };
  // Un second clic sur le même bouton demande avant d'enlever : on n'efface pas un paiement par erreur.
  const pick = (choice: "pack" | "solo") => (shown && shown.pack === (choice === "pack") ? setSure(true) : save(choice));
  return (
    <li>
      <div className="ct-row">
        <Face base={base} photo={student.photo} name={student.name} />
        <div className="ct-who">
          <strong><bdi>{student.name}</bdi></strong>
          {shown?.on ? <small>خلّص نهار <bdi dir="ltr">{shown.on}</bdi></small> : null}
        </div>
        <PaidChip paid={shown} single={single} />
      </div>
      {sure && shown ? (
        <div className="ct-unpay">
          <p>بغيتي تحيد الخلاص ديالو؟</p>
          <button type="button" className="ct-danger" onClick={() => save(null)}>آه، حيدو</button>
          <button type="button" className="ct-plain" onClick={() => setSure(false)}>لا</button>
        </div>
      ) : (
        <div className="ct-pay" role="group" aria-label={`الخلاص ديال ${student.name}`}>
          {single ? (
            <button type="button" className="is-only" data-pay="pack" aria-pressed={Boolean(shown)} onClick={() => (shown ? setSure(true) : save("solo"))}>{shown ? <Check size={20} aria-hidden="true" /> : null} خلّص</button>
          ) : <>
          <button type="button" data-pay="pack" aria-pressed={shown?.pack === true} onClick={() => pick("pack")}>{shown?.pack === true ? <Check size={20} aria-hidden="true" /> : null} خلّص PACK</button>
          <button type="button" data-pay="solo" aria-pressed={shown?.pack === false} onClick={() => pick("solo")}>{shown?.pack === false ? <Check size={20} aria-hidden="true" /> : null} خلّص SANS PACK</button>
          </>}
        </div>
      )}
    </li>
  );
}

/** Qui a payé ce mois, avec ou sans pack. */
export function CentrePay({ access, students, base, month, view, step, children }: {
  access: Access; students: CentreStudent[]; base: string; month: string; view: MonthView; step: Step; children?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "unpaid" | "pack" | "solo">("all");
  const [result, setResult] = useState<Result | null>(null);
  const paid = new Map(view.paid.map((row) => [row.id, row]));
  const state = (student: CentreStudent) => {
    const own = paid.get(student.id);
    return own ? (own.pack ? "pack" : "solo") : "unpaid";
  };
  const count = (wanted: string) => students.filter((student) => state(student) === wanted).length;
  const wanted = plainName(query);
  const shown = students.filter((student) => (filter === "all" || state(student) === filter) && plainName(student.name).includes(wanted));
  return (
    <>
      <KeepFresh />
      <Stepper step={step} name="الشهر" />
      <dl className={view.single ? "ct-stats is-pay is-two" : "ct-stats is-pay"}>
        {view.single ? <div className="is-pack"><dt>خلصو</dt><dd>{count("pack") + count("solo")}</dd></div> : <>
          <div className="is-pack"><dt>PACK</dt><dd>{count("pack")}</dd></div>
          <div className="is-solo"><dt>SANS PACK</dt><dd>{count("solo")}</dd></div>
        </>}
        <div className="is-unpaid"><dt>ما خلصوش</dt><dd>{count("unpaid")}</dd></div>
      </dl>
      {children}
      <section className="ct-card">
        <SearchBox query={query} onChange={setQuery} />
        <div className="ct-filters" role="group" aria-label="شكون يبان">
          {([["all", "كاملين", students.length], ["unpaid", "ما خلصوش", count("unpaid")], ["pack", "PACK", count("pack")], ["solo", view.single ? "خلصو" : "SANS PACK", count("solo")]] as const).filter(([id]) => !view.single || id !== "pack" || count("pack") > 0).map(([id, label, total]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} <b>{total}</b></button>
          ))}
        </div>
        <p className={result?.error ? "ct-msg is-error" : "ct-msg"} role="status">{result?.error ?? result?.ok ?? ""}</p>
        {shown.length === 0 ? <p className="ct-empty">ما كاين حتى تلميذ هنا.</p> : (
          <ol className="ct-list">
            {shown.map((student) => <PayRow key={student.id} access={access} student={student} base={base} month={month} single={view.single} paid={paid.get(student.id)} onDone={setResult} />)}
          </ol>
        )}
      </section>
    </>
  );
}

function AbsenceRow({ access, student, base, day, days, onDone }: { access: Access; student: CentreStudent; base: string; day: string; days: number[]; onDone: (result: Result) => void }) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const absent = days.includes(Number(day.slice(8)));
  const [shown, setShown] = useOptimistic(absent);
  const total = days.length + (shown === absent ? 0 : shown ? 1 : -1);
  const phone = student.parentPhone ?? student.phone;
  const href = phone ? phoneToTelHref(phone) : null;
  const toggle = () => {
    if (saving) return;
    startSaving(async () => {
      setShown(!shown);
      const result = await markAbsent(access, student.id, day, !shown).catch(() => LOST);
      onDone(result);
      if (result.ok) router.refresh();
    });
  };
  return (
    <li>
      <div className="ct-row">
        <Face base={base} photo={student.photo} name={student.name} />
        <div className="ct-who">
          <strong><bdi>{student.name}</bdi></strong>
          {total > 0 ? <small>غاب {timesInDarija(total)} فهاد الشهر</small> : null}
          {shown && href ? <a href={href}><Phone size={15} aria-hidden="true" /> {student.parentPhone ? "عيّط للوالدين" : "عيّط ليه"}</a> : null}
        </div>
        <button type="button" className="ct-absent" aria-pressed={shown} aria-label={`غايب: ${student.name}`} onClick={toggle}><CalendarX size={20} aria-hidden="true" /> غايب</button>
      </div>
    </li>
  );
}

/** L'appel d'un jour : un clic marque l'absence, un second l'enlève. */
export function CentreAbsences({ access, students, base, day, today, path, view, step }: {
  access: Access; students: CentreStudent[]; base: string; day: string; today: string; path: string; view: MonthView; step: Step;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const days = new Map(view.absences.map((row) => [row.id, row.days]));
  const isAbsent = (student: CentreStudent) => days.get(student.id)?.includes(Number(day.slice(8))) ?? false;
  const absent = students.filter(isAbsent).length;
  const wanted = plainName(query);
  const shown = students.filter((student) => (!only || isAbsent(student)) && plainName(student.name).includes(wanted));
  return (
    <>
      <KeepFresh />
      <Stepper step={step} name="النهار">
        <label className="ct-day">بدّل النهار
          <input type="date" value={day} max={today} aria-label="ختار النهار" onChange={(event) => { if (event.target.value) router.push(`${path}?v=ghyab&jour=${event.target.value}`, { scroll: false }); }} />
        </label>
      </Stepper>
      <section className="ct-card">
        <SearchBox query={query} onChange={setQuery} />
        <div className="ct-filters" role="group" aria-label="شكون يبان">
          <button type="button" aria-pressed={!only} onClick={() => setOnly(false)}>كاملين <b>{students.length}</b></button>
          <button type="button" aria-pressed={only} onClick={() => setOnly(true)}>الغايبين <b>{absent}</b></button>
        </div>
        <p className={result?.error ? "ct-msg is-error" : "ct-msg"} role="status">{result?.error ?? result?.ok ?? "كليكي «غايب» غير على اللي ما جاش."}</p>
        {shown.length === 0 ? <p className="ct-empty">{only && !query ? "حتى واحد ما غايب." : "ما كاين حتى تلميذ هنا."}</p> : (
          <ol className="ct-list">
            {shown.map((student) => <AbsenceRow key={`${student.id}-${day}`} access={access} student={student} base={base} day={day} days={days.get(student.id) ?? []} onDone={setResult} />)}
          </ol>
        )}
      </section>
    </>
  );
}
