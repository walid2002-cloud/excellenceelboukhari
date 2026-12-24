"use client";

import { useId, useRef, type ReactNode } from "react";
import { ChevronLeft, X } from "lucide-react";

type Line = { label: string; detail: string };

const Lines = ({ rows }: { rows: Line[] }) => (
  <ul>{rows.map((row, index) => (
    <li key={index}><bdi>{row.label}</bdi><strong><bdi>{row.detail}</bdi></strong></li>
  ))}</ul>
);

export function DayDetails({ tone, title, date, action, children, rows, empty, total, extra, dir, close }: {
  tone: "in" | "out"; title: string; date: string; action: string; children: ReactNode;
  rows: Line[]; empty: string; total: string; extra?: { title: string; rows: Line[] };
  dir: "ltr" | "rtl"; close: string;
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
      <dialog ref={dialog} className="ch-detail" aria-labelledby={heading} dir={dir}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <header>
          <div><h3 id={heading}>{title}</h3><small>{date}</small></div>
          <button type="button" aria-label={close} onClick={() => dialog.current?.close()}><X /></button>
        </header>
        {rows.length ? <Lines rows={rows} /> : <p>{empty}</p>}
        {extra ? <><h4>{extra.title}</h4><Lines rows={extra.rows} /></> : null}
        <footer>{total}</footer>
      </dialog>
    </>
  );
}
