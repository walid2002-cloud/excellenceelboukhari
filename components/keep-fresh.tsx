"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Relit la page à l'ouverture, au retour, et toutes les 15 secondes : un élève ajouté ailleurs apparaît tout seul. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    refresh();
    const timer = setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}
