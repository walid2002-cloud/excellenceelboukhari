"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { saveCombo } from "@/lib/actions";
import { formatDh } from "@/lib/format";
import type { Combo } from "@/lib/domain/combos";

/** Les formules de trois matières sans prix : l'administrateur l'écrit une fois, elle entre dans la base. */
export function MissingTrios({ levelId, combos, onSaved }: { levelId: string; combos: Combo[]; onSaved?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [price, setPrice] = useState("");
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const save = (combo: Combo) => {
    if (saving) return;
    startSaving(async () => {
      const result = await saveCombo(levelId, combo.subjectIds, Number(price)).catch(() => ({ error: "ما تسجلش. شوف الأنترنيت وعاود." }));
      if (result.error) return setError(result.error);
      setOpen(null);
      setError("");
      onSaved?.();
      router.refresh();
    });
  };
  return (
    <div className="nf-picks">
      {combos.map((combo) => open === combo.name ? (
        <div key={combo.name} className="nf-price">
          <strong><bdi dir="ltr">{combo.name}</bdi></strong>
          <label>الثمن فالشهر (درهم)
            <input inputMode="numeric" dir="ltr" value={price} autoFocus autoComplete="off" onChange={(event) => setPrice(event.target.value.replace(/\D/g, "").slice(0, 5))}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (Number(price) > 0) save(combo); } }} />
          </label>
          <small>وحدة بوحدة كيجيو {formatDh(combo.sum)}</small>
          {error ? <p role="alert">{error}</p> : null}
          <div>
            <button type="button" className="btn-blue" disabled={saving || !(Number(price) > 0)} onClick={() => save(combo)}>{saving ? "كنسجلو…" : "سجّل الثمن"}</button>
            <button type="button" className="btn-ghost" disabled={saving} onClick={() => setOpen(null)}>بلاش</button>
          </div>
        </div>
      ) : (
        <button key={combo.name} type="button" className="nf-pick is-missing" onClick={() => { setOpen(combo.name); setPrice(""); setError(""); }}>
          <span className="nf-tick" aria-hidden="true"><Plus size={18} strokeWidth={3} /></span>
          <span><strong><bdi dir="ltr">{combo.name}</bdi></strong></span>
          <b>كتب الثمن</b>
        </button>
      ))}
    </div>
  );
}
