"use client";

import { useFormStatus } from "react-dom";
import { useActionState, useEffect, useState } from "react";
import type { InstallmentStatus } from "@/lib/domain/billing";
import { initials, statusLabel } from "@/lib/format";
import type { Locale } from "@/lib/i18n/messages";
import type { ActionState } from "@/lib/result";

export function Logo({
  className = "brand-lockup",
  on = "dark",
}: {
  className?: string;
  on?: "dark" | "light";
}) {
  const src = on === "light" ? "/brand/logo-dark-sm.png" : "/brand/logo-sm.png";
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="Excellence Elboukhari" className={className} width={118} height={118} />
  );
}

export function LevelBadge({ code, color }: { code: string; color: string }) {
  const darkText = code === "3AC" || code === "TCS";
  return (
    <span className="badge" style={{ background: color, color: darkText ? "#1B1764" : "white" }}>
      {code}
    </span>
  );
}

export function StatusBadge({
  status,
  locale = "fr",
}: {
  status: InstallmentStatus | "none" | "open";
  locale?: Locale;
}) {
  // Affichage simple : Payé / Impayé / En retard (plus de « Partiel » ni « Soldé »).
  const visual =
    status === "paid" ? "paid"
    : status === "overdue" ? "overdue"
    : status === "none" ? "none"
    : "pending";
  const label =
    status === "none" ? (locale === "ar" ? "بدون استحقاق" : "Sans échéance")
    : status === "open" ? statusLabel("pending", locale)
    : statusLabel(status === "partial" ? "pending" : status, locale);
  return <span className={`badge badge-${visual}`}>{label}</span>;
}

export function Avatar({ first, last, id, hasPhoto, size = 44 }: { first: string; last: string; id?: string; hasPhoto?: boolean; size?: number }) {
  const [broken, setBroken] = useState(false);
  const showPhoto = Boolean(hasPhoto && id && !broken);
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/photos/${id}`} alt="" onError={() => setBroken(true)} />
      ) : (
        initials(first, last)
      )}
    </span>
  );
}

export function Submit({ children, variant = "btn-blue" }: { children: React.ReactNode; variant?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={variant} disabled={pending} type="submit">
      {pending ? "Enregistrement…" : children}
    </button>
  );
}

export function StateForm({
  action,
  children,
  className,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, {} as ActionState);
  // Une action réussie peut changer les retards : on prévient la pastille du menu.
  useEffect(() => {
    if (!state.ok) return;
    try {
      sessionStorage.removeItem("ee:overdue-count");
    } catch {
      // stockage indisponible
    }
    window.dispatchEvent(new Event("ee:data-changed"));
  }, [state]);
  return (
    <form action={formAction} className={className}>
      {children}
      {state.error || state.ok ? (
        <div style={{ gridColumn: "1 / -1", width: "100%" }}>
          {state.error ? <p className="form-error">{state.error}</p> : null}
          {state.ok ? <p className="form-ok">{state.ok}</p> : null}
        </div>
      ) : null}
    </form>
  );
}
