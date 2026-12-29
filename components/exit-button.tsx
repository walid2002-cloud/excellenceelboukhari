"use client";

import { useFormStatus } from "react-dom";
import { LogOut } from "lucide-react";

function Label() {
  const { pending } = useFormStatus();
  return <button type="submit" className="ct-exit" disabled={pending}><LogOut size={20} aria-hidden="true" /> {pending ? "كنخرجو…" : "خرج"}</button>;
}

export function ExitButton({ action }: { action: () => Promise<void> }) {
  return <form action={action} className="ct-exit-form"><Label /></form>;
}
