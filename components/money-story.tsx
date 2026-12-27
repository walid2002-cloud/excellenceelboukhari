"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { dh, type StoryPart } from "@/lib/domain/student-money";

export type MoneyBlock = { heading: string; hint?: string; parts: StoryPart[]; total: number };

/** « منين جات هاد الفلوس؟ » : payé − profs = reste, puis le même texte à copier. */
export function MoneyStory({ blocks, text }: { blocks: MoneyBlock[]; text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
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
      {blocks.filter((block) => block.parts.length > 0).map((block) => (
        <section key={block.heading} className="ms-block">
          <h3>{block.heading}</h3>
          {block.hint ? <p className="ms-hint">{block.hint}</p> : null}
          {block.parts.map((part) => (
            <div key={part.label} className="ms-part">
              <p><b>{part.label}</b><span>{studentsInDarija(part.students)}</span></p>
              <ul>
                {part.lines.map((line, index) => (
                  <li key={index}>
                    <span className="ms-who">{studentsInDarija(line.students)}{line.students > 1 ? "، كل واحد فيهم" : ""}</span>
                    <span className="ms-sum">
                      <span className="is-in">خلّص <b>{line.paid}</b></span>
                      {line.shares.map((share) => <span key={share.name} className="is-prof">− <bdi>{share.name}</bdi> <b>{share.amount}</b></span>)}
                      <span className={line.gain < 0 ? "is-left is-loss" : "is-left"}>= <bdi dir="ltr">{line.gain}</bdi></span>
                    </span>
                    {line.students > 1 ? <strong>{line.students} × <bdi dir="ltr">{line.gain}</bdi> = {dh(line.students * line.gain)}</strong> : null}
                    {line.note ? <small>{line.note}</small> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="ms-total"><span>المجموع</span><strong>{dh(block.total)}</strong></p>
        </section>
      ))}
      <button type="button" className={state === "done" ? "ms-copy is-done" : "ms-copy"} onClick={copy}>
        {state === "done" ? <Check size={22} aria-hidden="true" /> : <Copy size={22} aria-hidden="true" />}
        <span aria-live="polite">{state === "done" ? "تكوبا، لصقو فين بغيتي" : "كوبي الشرح"}</span>
      </button>
      {state === "failed" ? <textarea className="ms-text" readOnly rows={12} value={text} aria-label="الشرح، كوبيه من هنا" onFocus={(event) => event.target.select()} /> : null}
    </details>
  );
}
