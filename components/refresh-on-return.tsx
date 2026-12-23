"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { todayInCasablanca } from "@/lib/dates";
import { LIVE_TOPIC } from "@/lib/live-topic";
import { createClient } from "@/lib/supabase/client";

/**
 * Remet les chiffres à jour dès qu'une charge ou un encaissement change (Supabase Realtime),
 * quand on rouvre la page, et au passage de minuit (heure du Maroc).
 */
export function RefreshOnReturn({ today }: { today: string }) {
  const router = useRouter();
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(pending);
      pending = setTimeout(() => router.refresh(), 400);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const supabase = createClient();
    const channel = supabase.channel(LIVE_TOPIC).on("broadcast", { event: "changed" }, refresh).subscribe();
    document.addEventListener("visibilitychange", onVisible);
    // Vérifier le changement de jour au début de chaque minute, même sans événement.
    let midnight: ReturnType<typeof setTimeout>;
    const checkDay = () => {
      if (todayInCasablanca() !== today) {
        refresh();
        return;
      }
      midnight = setTimeout(checkDay, 60_050 - Date.now() % 60_000);
    };
    checkDay();
    const timer = setInterval(() => {
      if (todayInCasablanca() !== today) refresh();
      else onVisible();
    }, 30_000);
    return () => {
      clearTimeout(pending);
      clearInterval(timer);
      clearTimeout(midnight);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [router, today]);
  return null;
}
