"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { removeStudentPhoto } from "@/lib/actions";

/** Bouton « Supprimer la photo » avec confirmation sur place (admin). */
export function DeletePhotoButton({ studentId, compact = false, onDone }: { studentId: string; compact?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  if (message?.ok) return <span className="photo-del-ok">{message.ok}</span>;

  if (!confirming) {
    return (
      <button type="button" className={compact ? "photo-del-btn is-compact" : "photo-del-btn"} onClick={() => setConfirming(true)}>
        <Trash2 size={14} aria-hidden="true" /> Supprimer la photo
      </button>
    );
  }

  return (
    <span className="photo-del-confirm">
      <span>Supprimer cette photo ?</span>
      <button
        type="button"
        className="photo-del-yes"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await removeStudentPhoto(studentId);
            setMessage(res);
            if (res.ok) {
              onDone?.();
              router.refresh();
            }
          })
        }
      >
        {pending ? "Suppression…" : "Oui, supprimer"}
      </button>
      <button type="button" className="photo-del-no" disabled={pending} onClick={() => setConfirming(false)}>
        Annuler
      </button>
      {message?.error ? <span className="photo-del-err">{message.error}</span> : null}
    </span>
  );
}
