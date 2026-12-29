"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Atom, Leaf } from "lucide-react";
import { chooseOption, type Result } from "@/lib/centre-actions";
import type { Access } from "@/lib/centres";
import type { StudentOption } from "@/lib/domain/centres";

const CHOICES = [{ id: "svt", label: "SVT", Icon: Leaf }, { id: "pc", label: "PC", Icon: Atom }] as const;

export function OptionButtons({ value, onPick, big, name }: { value: StudentOption | null; onPick: (option: StudentOption) => void; big?: boolean; name?: string }) {
  return (
    <div className={big ? "ct-option is-big" : "ct-option"} role="group" aria-label={name ? `Option ديال ${name}` : "Option"}>
      {CHOICES.map(({ id, label, Icon }) => (
        <button key={id} type="button" data-option={id} aria-pressed={value === id} onClick={() => onPick(id)}>
          <Icon size={big ? 26 : 17} aria-hidden="true" /> {big ? `Option ${label}` : label}
        </button>
      ))}
    </div>
  );
}

/** Un clic enregistre. « clearable » : le secrétariat peut recliquer pour retirer un choix. */
export function OptionPicker({ access, studentId, name, value, big, clearable, onDone }: {
  access: Access; studentId: string; name: string; value: StudentOption | null; big?: boolean; clearable?: boolean; onDone: (result: Result) => void;
}) {
  const router = useRouter();
  const [, startSaving] = useTransition();
  const [shown, setShown] = useOptimistic(value);
  const pick = (option: StudentOption) => {
    if (option === shown && !clearable) return;
    const next = option === shown ? null : option;
    startSaving(async () => {
      setShown(next);
      const result = await chooseOption(access, studentId, next).catch((): Result => ({ error: "ما تسجلش. شوف الأنترنيت وعاود." }));
      onDone(result);
      if (result.ok) router.refresh();
    });
  };
  return <OptionButtons value={shown} onPick={pick} big={big} name={name} />;
}
