"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { removeStudentPhoto } from "@/lib/actions";

/**
 * « Supprimer la photo » (admin).
 * - variant "overlay" : petite pastille rouge posée sur le coin de la photo ;
 * - variant "inline"  : petit bouton dans une liste.
 * La confirmation s'affiche dans une petite bulle, sans déplacer la page.
 */
export function DeletePhotoButton({
  studentId,
  variant = "inline",
  onDone,
}: {
  studentId: string;
  variant?: "overlay" | "inline";
  onDone?: () => void;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  if (message?.ok && variant === "inline") return <span className="pdel-done">{message.ok}</span>;

  return (
    <span className={`pdel pdel-${variant}`}>
      <button
        type="button"
        className="pdel-trigger"
        onClick={() => setConfirming((v) => !v)}
        aria-label="Supprimer la photo"
        title="Supprimer la photo"
      >
        <Trash2 size={variant === "overlay" ? 12 : 13} aria-hidden="true" />
        {variant === "inline" ? <span>Supprimer</span> : null}
      </button>
      {confirming ? (
        <span className="pdel-pop" role="dialog" aria-label="Confirmer la suppression">
          <span className="pdel-q">Supprimer cette photo ?</span>
          <span className="pdel-actions">
            <button
              type="button"
              className="pdel-yes"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await removeStudentPhoto(studentId);
                  setMessage(res);
                  if (res.ok) {
                    setConfirming(false);
                    onDone?.();
                    router.refresh();
                  }
                })
              }
            >
              {pending ? "…" : "Supprimer"}
            </button>
            <button type="button" className="pdel-no" disabled={pending} onClick={() => setConfirming(false)}>
              Annuler
            </button>
          </span>
          {message?.error ? <span className="pdel-err">{message.error}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
