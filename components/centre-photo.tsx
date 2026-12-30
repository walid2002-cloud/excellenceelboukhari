"use client";

import { useRef, useState, useTransition } from "react";
import { Camera, UserRound } from "lucide-react";
import { savePhoto, type Result } from "@/lib/centre-actions";
import type { Access } from "@/lib/centres";

const MAX_SIDE = 1000;

/** Réduit la photo dans le téléphone : l'envoi est rapide même avec peu de réseau. */
async function shrink(source: Blob): Promise<Blob> {
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("image"))), "image/jpeg", 0.86));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Les initiales, avec une teinte qui reste toujours la même pour un nom. */
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join(/[؀-ۿ]/.test(name) ? "\u200c" : "").toUpperCase();
const tone = (name: string) => [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 5;

/** La photo, sinon les initiales. */
export function Face({ base, photo, name, number, big }: { base: string; photo: string | null; name: string; number?: number; big?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={big ? "ct-face is-big" : "ct-face"} data-tone={tone(name)} aria-hidden="true">
      <span>{photo && photo !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${base}/${photo}`} alt="" loading="lazy" onError={() => setBroken(photo)} />
      ) : initials(name) || <UserRound />}</span>
      {number ? <b>{number}</b> : null}
    </span>
  );
}

/** Bouton qui prend ou choisit une photo et l'enregistre tout de suite. */
export function PhotoButton({ access, studentId, has, onDone }: { access: Access; studentId: string; has: boolean; onDone: (result: Result) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [saving, startSaving] = useTransition();
  const pick = (file: File | undefined) => {
    if (!file) return;
    startSaving(async () => {
      try {
        const form = new FormData();
        form.set("photo", new File([await shrink(file)], "photo.jpg", { type: "image/jpeg" }));
        onDone(await savePhoto(access, studentId, form));
      } catch {
        onDone({ error: "هاد التصويرة ما تسجلاتش. جرب وحدة أخرى." });
      }
      if (input.current) input.current.value = "";
    });
  };
  return (
    <>
      <button type="button" className="ct-main" disabled={saving} onClick={() => input.current?.click()}>
        <Camera size={22} aria-hidden="true" /> {saving ? "كنسجلو…" : has ? "بدّل التصويرة" : "دير التصويرة"}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(event) => pick(event.target.files?.[0])} />
    </>
  );
}
