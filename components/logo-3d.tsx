"use client";

import { useEffect, useRef, useState } from "react";
import { Leaves } from "@/components/chouf-motion";

/** Le logo en 3D. Sans 3D (vieux téléphone, animations réduites), les trois feuilles restent dessinées. */
export function Logo3D() {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stop: (() => void) | undefined;
    let gone = false;
    // Les chiffres d'abord : la 3D se charge quand la page est déjà affichée.
    const timer = window.setTimeout(() => {
      import("@/lib/logo-3d").then(({ startLogo3d }) => {
        if (!gone && ref.current) stop = startLogo3d(ref.current, () => setReady(true));
      }).catch(() => { /* pas de 3D ici : le dessin simple reste */ });
    }, 250);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      stop?.();
    };
  }, []);
  return <div ref={ref} className={ready ? "l3 is-ready" : "l3"} aria-hidden="true"><Leaves /></div>;
}
