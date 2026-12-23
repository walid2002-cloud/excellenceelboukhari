"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";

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

/** Remet les chiffres à jour chaque minute et quand on rouvre la page sur le téléphone. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(refresh, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      clearInterval(timer);
    };
  }, [router]);
  return null;
}
