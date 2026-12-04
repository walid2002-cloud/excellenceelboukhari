"use client";

import { useFormStatus } from "react-dom";
import { useActionState } from "react";
import type { InstallmentStatus } from "@/lib/domain/billing";
import { initials, statusLabel } from "@/lib/format";
import type { ActionState } from "@/lib/result";

export function Logo({ className = "brand-lockup" }: { className?: string }) {
  return (
    // Le fichier officiel est utilisé tel quel, sans ombre ni recoloration.
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/logo.png" alt="Excellence Elboukhari" className={className} />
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

export function StatusBadge({ status }: { status: InstallmentStatus | "none" }) {
  return <span className={`badge badge-${status}`}>{status === "none" ? "Sans échéance" : statusLabel(status)}</span>;
}

export function Avatar({ first, last, id, hasPhoto, size = 44 }: { first: string; last: string; id?: string; hasPhoto?: boolean; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      {hasPhoto && id ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/photos/${id}`} alt="" />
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
  return (
    <form action={formAction} className={className}>
      {children}
      {state.error ? <p className="form-error">{state.error}</p> : null}
      {state.ok ? <p className="form-ok">{state.ok}</p> : null}
    </form>
  );
}
