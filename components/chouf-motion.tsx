"use client";

import { useState } from "react";

/** Les trois feuilles du logo : elles arrivent une par une et se rangent. */
export function Leaves({ className = "" }: { className?: string }) {
  return <span className={`ch-leaves ${className}`} aria-hidden="true"><i /><i /><i /></span>;
}

const PIECES = Array.from({ length: 26 }, (_, i) => {
  const angle = (i / 26) * Math.PI * 2 + (i % 3) * 0.2;
  const reach = 150 + ((i * 53) % 190);
  return {
    "--x": `${Math.round(Math.cos(angle) * reach)}px`,
    "--y": `${Math.round(Math.sin(angle) * reach * 0.62)}px`,
    "--r": `${(i * 97) % 540}deg`,
    "--d": `${(i % 5) * 0.03}s`,
  } as React.CSSProperties;
});

/** Carte du total : des feuilles s'envolent quand elle apparaît, et à chaque clic. */
export function PartyCard({ className, party, children }: { className: string; party: boolean; children: React.ReactNode }) {
  const [round, setRound] = useState(0);
  return (
    <div
      className={className}
      onClick={party ? () => setRound((now) => now + 1) : undefined}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const box = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty("--tx", String((event.clientX - box.left) / box.width - 0.5));
        event.currentTarget.style.setProperty("--ty", String((event.clientY - box.top) / box.height - 0.5));
      }}
      onPointerLeave={(event) => {
        event.currentTarget.style.removeProperty("--tx");
        event.currentTarget.style.removeProperty("--ty");
      }}
    >
      {party ? <span key={round} className="ch-party" aria-hidden="true">{PIECES.map((style, i) => <i key={i} style={style} />)}</span> : null}
      {children}
    </div>
  );
}
