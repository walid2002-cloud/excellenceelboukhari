"use client";

import { useEffect, useRef, useState } from "react";

const intl = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const format = (value: number) => intl.format(value).replace(/ /g, " ");

/** Chiffre qui défile de 0 à sa valeur à l'affichage (désactivé si l'utilisateur réduit les animations). */
export function CountUp({ value, duration = 900, whenVisible = false }: { value: number; duration?: number; whenVisible?: boolean }) {
  const [shown, setShown] = useState(value);
  const started = useRef(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (started.current) {
      setShown(value);
      return;
    }
    started.current = true;
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches || value === 0) {
      setShown(value);
      return;
    }
    let frame = 0;
    let start = 0;
    let finished = false;
    const tick = (now: number) => {
      start ||= now;
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(value * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
      else finished = true;
    };
    setShown(0);
    const run = () => {
      frame = requestAnimationFrame(tick);
    };
    let observer: IntersectionObserver | null = null;
    if (whenVisible && ref.current) {
      observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer?.disconnect();
        run();
      });
      observer.observe(ref.current);
    } else run();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      // Interrompu avant la fin (React relance les effets en développement) : on pourra recommencer.
      if (!finished) started.current = false;
    };
  }, [value, duration, whenVisible]);

  return <span ref={ref} className="count-up">{format(shown)}</span>;
}
