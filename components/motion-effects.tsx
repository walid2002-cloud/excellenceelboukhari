"use client";

import { useEffect } from "react";

const TILT_SELECTOR = ".kpi-card, .class-row, .today-card, .lrd, .stat-link, .level-card, .kpi, .mb-net";
const MAX_TILT = 5; // degrés

/**
 * Effet de profondeur : les cartes s'inclinent légèrement vers le pointeur (souris uniquement).
 * Aucun effet au toucher ni si l'utilisateur a demandé moins d'animations.
 */
export function MotionEffects() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (reduce.matches || !fine.matches) return;

    let current: HTMLElement | null = null;
    let frame = 0;

    const reset = (el: HTMLElement) => {
      el.style.removeProperty("--tilt-x");
      el.style.removeProperty("--tilt-y");
      el.style.removeProperty("--glare-x");
      el.style.removeProperty("--glare-y");
      el.classList.remove("is-tilting");
    };

    const onMove = (event: PointerEvent) => {
      const target = (event.target as Element | null)?.closest<HTMLElement>(TILT_SELECTOR) ?? null;
      if (current && current !== target) reset(current);
      current = target;
      if (!target) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        const px = (event.clientX - rect.left) / rect.width;
        const py = (event.clientY - rect.top) / rect.height;
        // Les grandes cartes s'inclinent moins que les petites.
        const scale = Math.min(1, 320 / Math.max(rect.width, 1));
        target.style.setProperty("--tilt-x", `${((0.5 - py) * MAX_TILT * scale).toFixed(2)}deg`);
        target.style.setProperty("--tilt-y", `${((px - 0.5) * MAX_TILT * scale).toFixed(2)}deg`);
        target.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`);
        target.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`);
        target.classList.add("is-tilting");
      });
    };

    const onLeave = () => {
      if (current) reset(current);
      current = null;
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
      if (current) reset(current);
    };
  }, []);

  return null;
}
