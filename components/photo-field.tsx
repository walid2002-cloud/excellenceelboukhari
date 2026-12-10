"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { initials } from "@/lib/format";
import { Avatar } from "@/components/ui";

export function PhotoField({
  first,
  last,
  studentId,
  hasPhoto,
  required = false,
}: {
  first: string;
  last: string;
  studentId?: string;
  hasPhoto?: boolean;
  required?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  function onPick(file: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    if (!file) {
      setPreview(null);
      return;
    }
    setPreview(URL.createObjectURL(file));
  }

  return (
    <div className="photo-field">
      <button
        type="button"
        className="photo-preview"
        onClick={() => inputRef.current?.click()}
        aria-label="Choisir une photo"
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" />
        ) : studentId && hasPhoto ? (
          <Avatar first={first} last={last} id={studentId} hasPhoto size={96} />
        ) : (
          <span className="photo-placeholder">{initials(first || "?", last || "?")}</span>
        )}
        <span className="photo-camera"><Camera size={16} /> Photo</span>
      </button>
      <input
        ref={inputRef}
        className="sr-only"
        name="photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        required={required && !hasPhoto && !preview}
        onChange={(event) => onPick(event.target.files?.[0] ?? null)}
      />
      <p className="muted">Touchez pour prendre ou choisir une photo (JPEG, PNG, WebP).</p>
    </div>
  );
}
