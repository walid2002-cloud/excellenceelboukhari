"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock } from "lucide-react";
import { saveStudentSlot } from "@/lib/actions";
import type { ClassSlot } from "@/lib/domain/class-slots";

/** Gros boutons : numéro du groupe, jours et heure. */
export function SlotButtons({ slots, value, onPick, disabled }: { slots: ClassSlot[]; value: string | null; onPick: (id: string) => void; disabled?: boolean }) {
  return (
    <div className="slot-picks">
      {slots.map((slot) => (
        <button key={slot.id} type="button" className="slot-pick" aria-pressed={value === slot.id} disabled={disabled} onClick={() => onPick(slot.id)}>
          <strong>{value === slot.id ? <Check size={20} strokeWidth={3} aria-hidden="true" /> : null} الكروب {slot.number}</strong>
          <span>{slot.days}</span>
          <b><Clock size={18} aria-hidden="true" /> <bdi dir="ltr">{slot.start}</bdi></b>
        </button>
      ))}
    </div>
  );
}

/** Fiche de l'élève : la secrétaire choisit ou change le groupe. */
export function StudentSlotCard({ studentId, slots, current }: { studentId: string; slots: ClassSlot[]; current: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(current);
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const pick = (id: string) => {
    if (id === value) return;
    startSaving(async () => {
      const result = await saveStudentSlot(studentId, id);
      setMessage(result);
      if (result.ok) {
        setValue(id);
        router.refresh();
      }
    });
  };
  return (
    <section className="sf-card slot-card">
      <h2>الكروب ديال <bdi>{slots[0].subjectCode}</bdi></h2>
      {!value ? <p className="slot-hint">مازال ما ختارش الكروب.</p> : null}
      <SlotButtons slots={slots} value={value} onPick={pick} disabled={saving} />
      <p className={message?.error ? "slot-msg is-error" : "slot-msg"} role="status">{saving ? "كنسجلو…" : message?.error ?? message?.ok ?? ""}</p>
    </section>
  );
}
