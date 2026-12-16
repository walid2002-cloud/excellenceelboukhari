"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { updateStudentPhoto } from "@/lib/actions";
import { initials } from "@/lib/format";
import { DeletePhotoButton } from "@/components/delete-photo-button";

export function StudentAvatarUpload({
  studentId,
  firstName,
  lastName,
  hasPhoto,
  photoPath,
  canEdit,
  canDeletePhoto = false,
}: {
  studentId: string;
  firstName: string;
  lastName: string;
  hasPhoto: boolean;
  photoPath: string | null;
  canEdit: boolean;
  canDeletePhoto?: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const existingUrl = hasPhoto
    ? `/api/photos/${studentId}?v=${encodeURIComponent(photoPath ?? "1")}`
    : null;
  const [preview, setPreview] = useState<string | null>(existingUrl);
  const [broken, setBroken] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const displaySrc = !broken ? preview : null;

  function handleFileChange(file: File | null) {
    if (!file) return;
    setError(null);
    setBroken(false);
    const localUrl = URL.createObjectURL(file);
    setPreview(localUrl);

    const fd = new FormData();
    fd.set("student_id", studentId);
    fd.set("photo_path", photoPath ?? "");
    fd.set("photo", file);

    startTransition(async () => {
      const res = await updateStudentPhoto({}, fd);
      if (res.error) {
        setError(res.error);
        setPreview(existingUrl);
      } else {
        router.refresh();
      }
    });
  }

  if (!canEdit) {
    return (
      <div className="sf-avatar-static" aria-hidden="true">
        {displaySrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displaySrc}
            alt={`${firstName} ${lastName}`}
            onError={() => setBroken(true)}
          />
        ) : (
          <span>{initials(firstName, lastName)}</span>
        )}
      </div>
    );
  }

  return (
    <div className="sf-avatar-wrap">
      <button
        type="button"
        className="sf-avatar-btn"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        aria-label={displaySrc ? "Changer la photo" : "Ajouter une photo"}
        title={displaySrc ? "Changer la photo" : "Ajouter une photo"}
      >
        {displaySrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displaySrc}
            alt={`${firstName} ${lastName}`}
            onError={() => setBroken(true)}
          />
        ) : (
          <span className="sf-avatar-initials">{initials(firstName, lastName)}</span>
        )}
        <span className="sf-avatar-badge" aria-hidden="true">
          <Camera size={13} />
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        name="photo"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
      />
      {error ? <p className="sf-avatar-err">{error}</p> : null}
      {canDeletePhoto && displaySrc && !isPending ? (
        <DeletePhotoButton studentId={studentId} variant="overlay" onDone={() => setPreview(null)} />
      ) : null}
    </div>
  );
}
