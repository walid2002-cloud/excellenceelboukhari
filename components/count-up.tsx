"use client";

import { useEffect, useRef, useState } from "react";

const intl = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const format = (value: number) => intl.format(value).replace(/ /g, " ");

/** Chiffre qui défile de 0 à sa valeur à l'affichage (désactivé si l'utilisateur réduit les animations). */
export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(value);
  const started = useRef(false);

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
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(value * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    setShown(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return <span className="count-up">{format(shown)}</span>;
}
