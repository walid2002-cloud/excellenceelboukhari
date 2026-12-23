"use client";

import { useEffect, useRef, useState } from "react";

/** Ajoute « is-in » quand le bloc devient visible : ses animations CSS démarrent à ce moment-là. */
export function InView({ className, children }: { className: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || seen) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setSeen(true);
      },
      { threshold: 0.2 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen]);
  return <div ref={ref} className={`${className}${seen ? " is-in" : ""}`}>{children}</div>;
}
