"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const TILT_SELECTOR =
  ".kpi-card, .today-card, .lrd, .stat-link, .level-card, .kpi, .mb-net, .tariff-card, .board-card, .sal-card, .month-choice-card";
const RIPPLE_SELECTOR = ".btn-blue, .btn-rose, .btn-gold, .btn-ghost, .btn-quiet";
const REVEAL_SELECTOR =
  ".page .card, .page .level-card, .page .today-card, .page .tariff-card, .page .board-card, .page .sal-card, .page .kpi-card, .page .kpi";
const MAX_TILT = 6; // degrés
/** Laisse React finir l'hydratation avant de modifier les cartes (sinon : erreur « hydration mismatch »). */
const HYDRATION_DELAY_MS = 800;

/**
 * Effets visuels : cartes qui s'inclinent en 3D, projecteur qui suit la souris, onde au clic,
 * apparition des cartes au défilement et entrée animée à chaque changement de page.
 * Rien ne se passe si l'utilisateur a demandé moins d'animations.
 */
export function MotionEffects() {
  const pathname = usePathname();

  // Entrée de page
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const page = document.querySelector<HTMLElement>(".page");
    page?.animate?.(
      [
        { opacity: 0, transform: "translateY(14px)", filter: "blur(6px)" },
        { opacity: 1, transform: "none", filter: "blur(0)" },
      ],
      { duration: 450, easing: "cubic-bezier(.2,.7,.2,1)" },
    );
  }, [pathname]);

  // Onde au clic + apparition au défilement (toutes plateformes)
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const onDown = (event: PointerEvent) => {
      const button = (event.target as Element | null)?.closest<HTMLElement>(RIPPLE_SELECTOR);
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const ripple = document.createElement("span");
      ripple.className = "ee-ripple";
      ripple.style.left = `${event.clientX - rect.left}px`;
      ripple.style.top = `${event.clientY - rect.top}px`;
      ripple.style.setProperty("--r", `${Math.max(rect.width, rect.height) * 2.4}px`);
      button.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 650);
    };
    document.addEventListener("pointerdown", onDown, { passive: true });

    const observer =
      "IntersectionObserver" in window
        ? new IntersectionObserver(
            (entries) => {
              entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                const el = entry.target as HTMLElement;
                el.classList.add("ee-show");
                el.classList.remove("ee-hide");
                observer?.unobserve(el);
                window.setTimeout(() => {
                  el.classList.remove("ee-show");
                  el.style.removeProperty("--ee-delay");
                }, 1400);
              });
            },
            { rootMargin: "0px 0px -6% 0px" },
          )
        : null;

    const seen = new WeakSet<HTMLElement>();
    let scheduled = 0;
    const scan = () => {
      scheduled = 0;
      if (!observer) return;
      const fold = window.innerHeight;
      let index = 0;
      document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        const top = el.getBoundingClientRect().top;
        if (top < fold) return; // déjà visible : on ne cache rien
        el.style.setProperty("--ee-delay", `${Math.min(index++ % 6, 5) * 0.06}s`);
        el.classList.add("ee-hide");
        observer.observe(el);
      });
    };
    const schedule = () => {
      if (!scheduled) scheduled = window.requestAnimationFrame(scan);
    };
    const firstScan = window.setTimeout(schedule, HYDRATION_DELAY_MS);
    // Recherche seulement quand des éléments sont ajoutés (pas à chaque frappe ou changement de texte).
    let idle = 0;
    const mountedAt = performance.now();
    const mutations = new MutationObserver((records) => {
      if (!records.some((record) => record.addedNodes.length > 0)) return;
      window.clearTimeout(idle);
      idle = window.setTimeout(schedule, Math.max(120, HYDRATION_DELAY_MS - (performance.now() - mountedAt)));
    });
    const root = document.querySelector(".main") ?? document.body;
    mutations.observe(root, { childList: true, subtree: true });

    return () => {
      document.removeEventListener("pointerdown", onDown);
      mutations.disconnect();
      window.clearTimeout(idle);
      window.clearTimeout(firstScan);
      observer?.disconnect();
      if (scheduled) cancelAnimationFrame(scheduled);
      document.querySelectorAll<HTMLElement>(".ee-hide").forEach((el) => el.classList.remove("ee-hide"));
    };
  }, []);

  // Inclinaison 3D + projecteur (souris uniquement)
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (reduce.matches || !fine.matches) return;

    let current: HTMLElement | null = null;
    let frame = 0;
    const readyAt = performance.now() + HYDRATION_DELAY_MS;

    const reset = (el: HTMLElement) => {
      el.style.removeProperty("--tilt-x");
      el.style.removeProperty("--tilt-y");
      el.style.removeProperty("--glare-x");
      el.style.removeProperty("--glare-y");
      el.classList.remove("is-tilting");
    };

    const onMove = (event: PointerEvent) => {
      if (performance.now() < readyAt) return;
      const element = event.target as Element | null;
      const target = element?.closest<HTMLElement>(TILT_SELECTOR) ?? null;
      if (current && current !== target) reset(current);
      current = target;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // (Projecteur supprimé : il redessinait les cartes à chaque mouvement de souris.)
        if (!target) return;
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
