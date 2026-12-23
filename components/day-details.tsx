"use client";

import { useId, useRef, type ReactNode } from "react";
import { ChevronLeft, X } from "lucide-react";

export function DayDetails({ tone, title, date, action, children, rows, empty, total }: {
  tone: "in" | "out"; title: string; date: string; action: string; children: ReactNode;
  rows: { label: string; detail: string }[]; empty: string; total: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  return (
    <>
      <button type="button" className={`ch-move ch-${tone}`} aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}>
        {children}
        <span className="ch-action">{action}<ChevronLeft size={16} aria-hidden="true" /></span>
      </button>
      <dialog ref={dialog} className="ch-detail" aria-labelledby={heading} dir="rtl"
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <header>
          <div><h3 id={heading}>{title}</h3><small>{date}</small></div>
          <button type="button" aria-label="سدّ" onClick={() => dialog.current?.close()}><X /></button>
        </header>
        {rows.length ? <ul>{rows.map((row, index) => (
          <li key={index}><bdi>{row.label}</bdi><strong><bdi>{row.detail}</bdi></strong></li>
        ))}</ul> : <p>{empty}</p>}
        <footer>{total}</footer>
      </dialog>
    </>
  );
}
