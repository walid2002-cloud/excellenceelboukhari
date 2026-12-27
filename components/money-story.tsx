"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import type { StoryPart } from "@/lib/domain/teacher-story";

/** « منين جات هاد الفلوس؟ » : combien d'élèves par formule, et le texte à copier. */
export function MoneyStory({ parts, total, text }: { parts: StoryPart[]; total: number; text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const most = Math.max(1, ...parts.map((part) => part.amount));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
      setTimeout(() => setState("idle"), 2500);
    } catch {
      setState("failed");
    }
  };
  return (
    <details className="ch-calc ms">
      <summary>منين جات هاد الفلوس؟</summary>
      <ul>
        {parts.map((part) => (
          <li key={part.label}>
            <p><b>{part.label}</b><span>{studentsInDarija(part.students)}</span></p>
            <i aria-hidden="true"><em style={{ width: `${(part.amount / most) * 100}%` }} /></i>
            <strong>{part.amount.toLocaleString("fr-FR")} درهم</strong>
            <ol>
              {part.lines.map((line) => (
                <li key={`${line.price}|${line.note}`}>
                  <span>{studentsInDarija(line.students)} <b>×</b> {line.price.toLocaleString("fr-FR")} درهم</span>
                  <b>= {(line.students * line.price).toLocaleString("fr-FR")}</b>
                  {line.note ? <small>{line.note}</small> : null}
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
      <p className="ms-total"><span>المجموع</span><strong>{total.toLocaleString("fr-FR")} درهم</strong></p>
      <button type="button" className={state === "done" ? "ms-copy is-done" : "ms-copy"} onClick={copy}>
        {state === "done" ? <Check size={22} aria-hidden="true" /> : <Copy size={22} aria-hidden="true" />}
        <span aria-live="polite">{state === "done" ? "تكوبا، لصقو فين بغيتي" : "كوبي الشرح"}</span>
      </button>
      {state === "failed" ? <textarea className="ms-text" readOnly rows={12} value={text} aria-label="الشرح، كوبيه من هنا" onFocus={(event) => event.target.select()} /> : null}
    </details>
  );
}
