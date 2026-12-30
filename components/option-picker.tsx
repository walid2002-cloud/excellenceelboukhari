"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Atom, Leaf, Lock } from "lucide-react";
import { chooseOption, type Result } from "@/lib/centre-actions";
import type { Access } from "@/lib/centres";
import type { StudentOption } from "@/lib/domain/centres";

const CHOICES = [{ id: "svt", label: "SVT", Icon: Leaf }, { id: "pc", label: "PC", Icon: Atom }] as const;

export function OptionButtons({ value, onPick, big, name, disabled }: { value: StudentOption | null; onPick: (option: StudentOption) => void; big?: boolean; name?: string; disabled?: boolean }) {
  return (
    <div className={big ? "ct-option is-big" : "ct-option"} role="group" aria-label={name ? `Option ديال ${name}` : "Option"}>
      {CHOICES.map(({ id, label, Icon }) => (
        <button key={id} type="button" data-option={id} aria-pressed={value === id} disabled={disabled} onClick={() => onPick(id)}>
          <Icon size={big ? 26 : 17} aria-hidden="true" /> {big ? `Option ${label}` : label}
        </button>
      ))}
    </div>
  );
}

/** L'option enregistrée : un cadenas, plus aucun bouton. */
function OptionBadge({ value, big }: { value: StudentOption; big?: boolean }) {
  const { label, Icon } = CHOICES.find((choice) => choice.id === value)!;
  return <span className={big ? "ct-opt is-big" : "ct-opt"} data-chosen={value}><Icon size={big ? 26 : 19} aria-hidden="true" /> Option {label} <Lock size={big ? 20 : 15} aria-label="مسجلة ومسدودة" /></span>;
}

function useOption(access: Access, studentId: string, onDone: (result: Result) => void) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [asked, setAsked] = useState<StudentOption | null>(null);
  const save = (option: StudentOption, change: boolean) => {
    setAsked(option);
    startSaving(async () => {
      const result = await chooseOption(access, studentId, option, change).catch((): Result => ({ error: "ما تسجلش. شوف الأنترنيت وعاود." }));
      onDone(result);
      setAsked(null);
      router.refresh();
    });
  };
  return { saving, asked, setAsked, save };
}

/** On choisit une seule fois, puis c'est enregistré et fermé. « confirm » : l'élève confirme avant, il ne pourra plus changer. */
export function OptionPicker({ access, studentId, name, value, big, confirm, onDone }: {
  access: Access; studentId: string; name: string; value: StudentOption | null; big?: boolean; confirm?: boolean; onDone: (result: Result) => void;
}) {
  const { saving, asked, setAsked, save } = useOption(access, studentId, onDone);
  if (value) return <OptionBadge value={value} big={big} />;
  return (
    <>
      <OptionButtons value={asked} onPick={(option) => (confirm ? setAsked(option) : save(option, false))} big={big} name={name} disabled={saving} />
      {confirm && asked ? (
        <div className="ct-opt-sure">
          <p>متأكد من Option {asked.toUpperCase()}؟ من بعد ما تقدرش تبدلها.</p>
          <button type="button" className="ct-main" disabled={saving} onClick={() => save(asked, false)}>{saving ? "كنسجلو…" : "آه، سجّل"}</button>
          <button type="button" className="ct-plain" disabled={saving} onClick={() => setAsked(null)}>لا</button>
        </div>
      ) : null}
    </>
  );
}

/** Le secrétariat corrige une erreur, dans la fiche seulement et après confirmation. */
export function OptionChange({ access, studentId, name, value, onDone }: { access: Access; studentId: string; name: string; value: StudentOption; onDone: (result: Result) => void }) {
  const { saving, asked, setAsked, save } = useOption(access, studentId, onDone);
  const other: StudentOption = value === "svt" ? "pc" : "svt";
  return (
    <div className="ct-opt-edit">
      <OptionBadge value={value} />
      {asked ? (
        <div className="ct-opt-sure">
          <p>نبدلو Option ديال <bdi>{name}</bdi> من {value.toUpperCase()} لـ {other.toUpperCase()}؟</p>
          <button type="button" className="ct-main" disabled={saving} onClick={() => save(other, true)}>{saving ? "كنسجلو…" : "آه، بدّل"}</button>
          <button type="button" className="ct-plain" disabled={saving} onClick={() => setAsked(null)}>لا</button>
        </div>
      ) : <button type="button" className="ct-link" onClick={() => setAsked(other)}>غالطة؟ بدّلها لـ {other.toUpperCase()}</button>}
    </div>
  );
}
