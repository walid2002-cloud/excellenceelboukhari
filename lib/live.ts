import "server-only";

import { after } from "next/server";
import { LIVE_TOPIC } from "@/lib/live-topic";
import { publicEnv, serviceKey } from "@/lib/supabase/env";

/** Prévient les tableaux de bord ouverts qu'un encaissement ou une charge a changé. */
export function notifyDashboard() {
  const env = publicEnv();
  const key = serviceKey();
  if (!env || !key) return;
  after(async () => {
    try {
      await fetch(`${env.url}/realtime/v1/api/broadcast`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ topic: LIVE_TOPIC, event: "changed", payload: {} }] }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      // Le rafraîchissement périodique du tableau de bord prend le relais.
    }
  });
}
