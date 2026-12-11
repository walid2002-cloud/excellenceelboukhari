"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { MoreHorizontal, Archive, Trash2 } from "lucide-react";
import { archiveStudentAction, deleteStudentAction } from "@/lib/actions";
import type { ActionState } from "@/lib/result";
import type { Messages } from "@/lib/i18n/messages";

type Labels = Messages["studentFile"];

function Confirm({ children, variant }: { children: React.ReactNode; variant: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={variant} disabled={pending}>
      {pending ? "…" : children}
    </button>
  );
}

export function StudentActionsMenu({
  studentId,
  name,
  hasPayments,
  today,
  labels,
  trigger = "menu",
  stay = false,
}: {
  studentId: string;
  name: string;
  hasPayments: boolean;
  today: string;
  labels: Labels;
  /** « menu » : bouton ⋯ ; « trash » : corbeille (listes) ; « button » : bouton texte rouge (fiche). */
  trigger?: "menu" | "trash" | "button";
  /** Rester sur la page après suppression (listes) au lieu de revenir aux groupes. */
  stay?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"delete" | "archive" | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [deleteState, deleteAction] = useActionState(deleteStudentAction, {} as ActionState);
  const [archiveState, archiveAction] = useActionState(archiveStudentAction, {} as ActionState);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDialog(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialog]);

  return (
    <div className="sa-menu" ref={menuRef}>
      {trigger === "button" ? (
        <button
          type="button"
          className="btn-quiet sa-delete-btn"
          onClick={() => setDialog(hasPayments ? "archive" : "delete")}
        >
          <Trash2 size={16} aria-hidden /> {labels.deleteBtn}
        </button>
      ) : trigger === "trash" ? (
        <button
          type="button"
          className="sa-trigger sa-trash"
          aria-label={`${labels.deleteBtn} : ${name}`}
          title={labels.deleteBtn}
          onClick={() => setDialog(hasPayments ? "archive" : "delete")}
        >
          <Trash2 size={18} aria-hidden />
        </button>
      ) : (
        <button
          type="button"
          className="sa-trigger"
          aria-label={labels.menu}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <MoreHorizontal size={20} aria-hidden />
        </button>
      )}
      {open && trigger === "menu" ? (
        <div className="sa-list" role="menu">
          {!hasPayments ? (
            <button
              type="button"
              role="menuitem"
              className="sa-item sa-danger"
              onClick={() => {
                setOpen(false);
                setDialog("delete");
              }}
            >
              <Trash2 size={16} aria-hidden /> {labels.deleteBtn}
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="sa-item"
            onClick={() => {
              setOpen(false);
              setDialog("archive");
            }}
          >
            <Archive size={16} aria-hidden /> {labels.archiveBtn}
          </button>
          {hasPayments ? <p className="sa-hint">{labels.deleteBlocked}</p> : null}
        </div>
      ) : null}

      {dialog ? (
        <div className="sa-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDialog(null);
        }}>
          <div className="sa-dialog card" role="dialog" aria-modal="true" aria-labelledby="sa-title">
            {dialog === "delete" && deleteState.ok ? (
              <div>
                <p className="form-ok">{deleteState.ok}</p>
                <div className="sa-actions">
                  <button type="button" className="btn-blue" onClick={() => setDialog(null)}>{labels.close}</button>
                </div>
              </div>
            ) : dialog === "delete" ? (
              <form action={deleteAction}>
                <input type="hidden" name="student_id" value={studentId} />
                {stay ? <input type="hidden" name="stay" value="1" /> : null}
                <h2 id="sa-title">{labels.deleteTitle} « {name} » ?</h2>
                <p className="sa-effect">{labels.deleteEffect}</p>
                {deleteState.error ? <p className="form-error">{deleteState.error}</p> : null}
                <div className="sa-actions">
                  <button type="button" className="btn-quiet" onClick={() => setDialog(null)}>{labels.cancel}</button>
                  <Confirm variant="btn-rose">{labels.confirmDelete}</Confirm>
                </div>
              </form>
            ) : archiveState.ok ? (
              <div>
                <h2 id="sa-title">{labels.archivedBadge}</h2>
                <p className="form-ok">{archiveState.ok}</p>
                <div className="sa-actions">
                  <button type="button" className="btn-blue" onClick={() => setDialog(null)}>{labels.close}</button>
                </div>
              </div>
            ) : (
              <form action={archiveAction}>
                <input type="hidden" name="student_id" value={studentId} />
                <h2 id="sa-title">{labels.archiveTitle} « {name} » ?</h2>
                {hasPayments && trigger !== "menu" ?<p className="sa-hint sa-blocked">{labels.deleteBlocked}</p> : null}
                <p className="sa-effect">{labels.archiveEffect}</p>
                <label className="field">
                  {labels.archiveDate}
                  <input type="date" name="archived_on" defaultValue={today} required />
                </label>
                {archiveState.error ? <p className="form-error">{archiveState.error}</p> : null}
                <div className="sa-actions">
                  <button type="button" className="btn-quiet" onClick={() => setDialog(null)}>{labels.cancel}</button>
                  <Confirm variant="btn-blue">{labels.confirmArchive}</Confirm>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
