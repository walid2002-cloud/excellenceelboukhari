"use client";

import { useState } from "react";
import { Check, Gift } from "lucide-react";
import { createStudent } from "@/lib/actions";
import { formatMonth, shiftMonth, todayInCasablanca } from "@/lib/dates";
import { firstMonthAmount, prorationFor } from "@/lib/domain/proration";
import { formatDh, levelLabel } from "@/lib/format";
import type { GroupItem, Level, Plan } from "@/lib/data";
import { SlotButtons } from "@/components/slot-picker";
import { canBeFree, slotsFor } from "@/lib/domain/class-slots";
import { PhotoField } from "@/components/photo-field";
import { StateForm, Submit } from "@/components/ui";

const EMPTY = { first_name: "", last_name: "", parent_phone: "", parent_name: "", notes: "" };

/** Inscription en trois étapes sur un seul écran : qui, quel niveau, quelles matières. */
export function StudentForm({ levels, plans, groups, defaultLevelId, defaultEnrolledOn, onlyMonth, onlyMonthLabel, allowFree = false }: {
  levels: Level[];
  plans: Plan[];
  groups: GroupItem[];
  defaultLevelId?: string;
  defaultEnrolledOn?: string;
  /** Inscription pour un seul mois passé (ex. venu en novembre puis parti). */
  onlyMonth?: string;
  onlyMonthLabel?: string;
  /** Administrateur : peut inscrire un élève gratuit dans la classe du propriétaire. */
  allowFree?: boolean;
}) {
  // Champs contrôlés : rien n'est effacé si la base refuse l'inscription.
  const [fields, setFields] = useState(EMPTY);
  const [levelId, setLevelId] = useState(levels.some((level) => level.id === defaultLevelId) ? defaultLevelId! : "");
  const [selected, setSelected] = useState<string[]>([]);
  const [groupChoice, setGroupChoice] = useState<Record<string, string>>({});
  const [slotId, setSlotId] = useState<string | null>(null);
  const [free, setFree] = useState(false);
  const [enrolledOn, setEnrolledOn] = useState(defaultEnrolledOn ?? todayInCasablanca());

  const levelPlans = plans.filter((plan) => plan.level_id === levelId && plan.active);
  const subjectPlans = levelPlans.filter((plan) => plan.kind === "subject");
  const packs = levelPlans.filter((plan) => plan.kind === "pack");
  const levelCode = levels.find((level) => level.id === levelId)?.code ?? "";
  const freePlan = allowFree ? subjectPlans.find((plan) => canBeFree(levelCode, plan.subjects.map((subject) => subject.code))) : undefined;
  const chosen = levelPlans.filter((plan) => selected.includes(plan.id));
  const subjectIds = [...new Set(chosen.flatMap((plan) => plan.subjects.map((subject) => subject.id)))];
  const slots = slotsFor(levelCode, chosen.flatMap((plan) => plan.subjects.map((subject) => subject.code)));
  const groupsOf = (subjectId: string) =>
    groups.filter((group) => group.active && group.level.id === levelId && group.subject.id === subjectId);
  // Un groupe par matière choisie : le seul qui existe, ou celui choisi dans la liste.
  const groupFor = (subjectId: string) => {
    const options = groupsOf(subjectId);
    return (options.find((group) => group.id === groupChoice[subjectId]) ?? options[0])?.id;
  };

  // Même règle et même arrondi que la base.
  const rule = /^\d{4}-\d{2}-\d{2}$/.test(enrolledOn) ? prorationFor(enrolledOn) : null;
  const monthly = chosen.reduce((sum, plan) => sum + plan.price_dh, 0);
  const first = rule ? chosen.reduce((sum, plan) => sum + firstMonthAmount(plan.price_dh, rule), 0) : 0;

  const input = (name: keyof typeof EMPTY) => ({
    name,
    value: fields[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFields((now) => ({ ...now, [name]: event.target.value })),
  });

  function toggle(plan: Plan) {
    setSelected((now) => {
      if (now.includes(plan.id)) return now.filter((id) => id !== plan.id);
      // Un pack remplace tout ; une matière remplace le pack.
      if (plan.kind === "pack") return [plan.id];
      return [...now.filter((id) => !packs.some((pack) => pack.id === id)), plan.id];
    });
  }

  const planButton = (plan: Plan, index: number) => {
    const on = selected.includes(plan.id);
    const teacher = plan.kind === "subject" ? groupsOf(plan.subjects[0]?.id)[0]?.teacher?.full_name : null;
    return (
      <button key={plan.id} type="button" className="nf-pick" aria-pressed={on} style={{ animationDelay: `${index * 40}ms` }} onClick={() => toggle(plan)}>
        <span className="nf-tick" aria-hidden="true">{on ? <Check size={18} strokeWidth={3} /> : null}</span>
        <span><strong><bdi>{plan.name}</bdi></strong>{teacher ? <small><bdi>{teacher}</bdi></small> : null}</span>
        <b>{formatDh(plan.price_dh)}</b>
      </button>
    );
  };

  return (
    <StateForm action={createStudent} className="nf">
      <section className="card nf-step">
        <h2><i>1</i> شكون هو؟</h2>
        <div className="nf-fields">
          <label className="field">السمية<input {...input("first_name")} required autoComplete="off" /></label>
          <label className="field">السمية العائلية<input {...input("last_name")} required autoComplete="off" /></label>
          <label className="field">نمرة الوالدين<input {...input("parent_phone")} type="tel" inputMode="tel" dir="ltr" placeholder="06 00 00 00 00" autoComplete="off" /></label>
        </div>
      </section>

      <section className="card nf-step">
        <h2><i>2</i> شمن مستوى؟</h2>
        <div className="nf-levels">
          {levels.map((level) => (
            <button key={level.id} type="button" aria-pressed={level.id === levelId} onClick={() => { setLevelId(level.id); setSelected([]); setFree(false); }}>
              {levelLabel(level.code)}
            </button>
          ))}
        </div>
        <input type="hidden" name="level_id" value={levelId} />
      </section>

      {levelId ? (
        <section className="card nf-step" key={levelId}>
          <h2><i>3</i> شنو غيقرا؟</h2>
          {levelPlans.length === 0 ? <p className="callout">هاد المستوى ما فيهش أثمنة. المدير كيزيدهم من «الأثمنة».</p> : null}
          {freePlan ? (
            <button type="button" className="nf-free" aria-pressed={free} onClick={() => { setFree(!free); setSelected(free ? [] : [freePlan.id]); }}>
              <Gift size={32} aria-hidden="true" />
              <span>
                <strong>Gratuit · فابور</strong>
                <small>{free ? `غيقرا ${freePlan.name} بلا ما يخلّص والو` : `كليكي هنا إلا كان غيقرا ${freePlan.name} فابور`}</small>
              </span>
              {free ? <Check size={26} strokeWidth={3} aria-hidden="true" /> : null}
            </button>
          ) : null}
          {free ? <input type="hidden" name="free" value="1" /> : <div className="nf-picks">{subjectPlans.map(planButton)}</div>}
          {!free && packs.length > 0 ? <><h3>ولا باك</h3><div className="nf-picks">{packs.map(planButton)}</div></> : null}
          {subjectIds.filter((id) => groupsOf(id).length > 1).map((id) => (
            <label key={id} className="field">
              <span>شمن كروب ديال <bdi>{groupsOf(id)[0].subject.name}</bdi>؟</span>
              <select value={groupFor(id)} onChange={(event) => setGroupChoice((now) => ({ ...now, [id]: event.target.value }))}>
                {groupsOf(id).map((group) => <option key={group.id} value={group.id}>{group.name} · {group.teacher?.full_name ?? "بلا أستاذ"}</option>)}
              </select>
            </label>
          ))}
          {slots.length > 0 ? (
            <div className="nf-slots">
              <h3>شمن كروب ديال <bdi>{slots[0].subjectCode}</bdi>؟</h3>
              <SlotButtons slots={slots} value={slotId} onPick={(id) => setSlotId((now) => (now === id ? null : id))} />
              {free ? null : <p className="slot-hint">إلا ما عارفش دابا، يقدر يختار من بعد.</p>}
              {slotId ? <input type="hidden" name="slot_id" value={slotId} /> : null}
            </div>
          ) : null}
          {chosen.map((plan) => <input key={plan.id} type="hidden" name="plan_id" value={plan.id} />)}
          {subjectIds.map((id) => groupFor(id)).filter(Boolean).map((id) => <input key={id} type="hidden" name="group_id" value={id} />)}
        </section>
      ) : null}

      <details className="card nf-more" open={Boolean(onlyMonth || defaultEnrolledOn)}>
        <summary>زيد معلومات (ماشي ضروري)</summary>
        <div className="nf-fields">
          <label className="field">نهار التسجيل<input type="date" name="enrolled_on" value={enrolledOn} onChange={(event) => setEnrolledOn(event.target.value)} required /></label>
          <label className="field">سمية الأب ولا الأم<input {...input("parent_name")} autoComplete="off" /></label>
          <label className="field">ملاحظة<input {...input("notes")} autoComplete="off" /></label>
        </div>
        {onlyMonth ? (
          <label className="only-month-check">
            <input type="checkbox" name="only_month" value={onlyMonth} defaultChecked />
            <span>غير {onlyMonthLabel}: ما يتحسبوش عليه الشهورة الجاية</span>
          </label>
        ) : null}
        <PhotoField first={fields.first_name} last={fields.last_name} />
      </details>

      <div className="nf-pay" aria-live="polite">
        {free && chosen.length > 0 ? (
          <p key="free"><span>خاصو يخلّص</span><strong>Gratuit</strong><small>ما كيتحسب عليه والو، لا دابا ولا الشهورة الجاية.</small></p>
        ) : rule && chosen.length > 0 ? (
          <p key={first}>
            <span>خاصو يخلّص دابا</span>
            <strong>{formatDh(first)}</strong>
            <small>
              {rule.rule === "two_months"
                ? `على ${formatMonth(rule.billedMonth)}، وآخر هاد الشهر داخل فيه. `
                : rule.pct < 100 ? `نص الثمن حيت بدا من بعد 15. ` : ""}
              {onlyMonth ? null : `من ${formatMonth(shiftMonth(rule.billedMonth, 1))}: ${formatDh(monthly)} فالشهر.`}
            </small>
          </p>
        ) : <p><span>{levelId ? "ختار شنو غيقرا" : "ختار المستوى"}</span></p>}
        <Submit variant="btn-blue nf-send">سجّل التلميذ</Submit>
      </div>
    </StateForm>
  );
}
