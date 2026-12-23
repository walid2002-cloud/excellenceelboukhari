"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { todayInCasablanca } from "@/lib/dates";
import { LIVE_TOPIC } from "@/lib/live-topic";
import { createClient } from "@/lib/supabase/client";

const arabicVoice = () => window.speechSynthesis.getVoices().find((voice) => voice.lang.toLowerCase().startsWith("ar"));

/** Lit la phrase à voix haute. Caché si le téléphone n'a pas de voix arabe. */
export function ListenButton({ text, small = false }: { text: string; small?: boolean }) {
  const [ready, setReady] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const check = () => setReady(Boolean(arabicVoice()));
    check();
    window.speechSynthesis.addEventListener("voiceschanged", check);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", check);
      window.speechSynthesis.cancel();
    };
  }, []);
  if (!ready) return null;

  function speak() {
    window.speechSynthesis.cancel();
    if (speaking) return setSpeaking(false);
    const voice = arabicVoice();
    const speech = new SpeechSynthesisUtterance(text);
    if (voice) speech.voice = voice;
    speech.lang = voice?.lang ?? "ar";
    speech.rate = 0.85;
    speech.onend = speech.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(speech);
  }

  return (
    <button type="button" className={`ch-listen${small ? " is-small" : ""}${speaking ? " is-on" : ""}`} onClick={speak} aria-label="سمع">
      <Volume2 size={small ? 20 : 22} aria-hidden="true" />{small ? null : " سمع"}
    </button>
  );
}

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
