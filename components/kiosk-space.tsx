"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, Camera, Check, Phone, ImageUp, LogOut, Search, UserRound, Users, X } from "lucide-react";
import { kioskContact, kioskLevelStudents, kioskSaveName, kioskSavePhones, kioskSavePhoto, kioskSearch, type KioskLevel, type KioskStudent } from "@/lib/kiosk-actions";

const IDLE_RESET_MS = 120_000;
const MAX_SIDE = 900;

/** Redimensionne et convertit en JPEG (supprime aussi les données cachées de l'appareil). */
async function toJpeg(source: Blob): Promise<Blob> {
  const url = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image"));
      el.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("blob"))), "image/jpeg", 0.86),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function CameraCapture({ onCapture, onClose }: { onCapture: (blob: Blob) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      })
      .catch(() => setError("La caméra n'est pas accessible. Autorisez la caméra ou téléchargez une photo."));
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const shoot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const side = Math.min(video.videoWidth, video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Image en miroir comme l'aperçu, recadrée en carré au centre.
    ctx.translate(side, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, side, side);
    canvas.toBlob((blob) => blob && onCapture(blob), "image/jpeg", 0.9);
  };

  return (
    <div className="ks-camera" role="dialog" aria-modal="true" aria-label="Prendre une photo">
      <div className="ks-camera-frame">
        {error ? <p className="ks-camera-error">{error}</p> : <video ref={videoRef} playsInline muted />}
        <span className="ks-camera-guide" aria-hidden="true" />
      </div>
      <div className="ks-camera-actions">
        <button type="button" className="btn-ghost" onClick={onClose}><X size={18} /> Annuler</button>
        {error ? null : (
          <button type="button" className="ks-shutter" onClick={shoot} aria-label="Prendre la photo">
            <span />
          </button>
        )}
      </div>
    </div>
  );
}

const LEVEL_LABEL: Record<string, string> = {
  "3AC": "3ème collège",
  TCS: "Tronc commun",
  "1BAC": "1er bac",
  "2BAC": "2ème bac",
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function KioskSpace({ logoutAction, levels }: { logoutAction: () => Promise<void>; levels: KioskLevel[] }) {
  const [level, setLevel] = useState<KioskLevel | null>(null);
  const [roster, setRoster] = useState<KioskStudent[]>([]);
  const [loadingRoster, startRoster] = useTransition();
  const [filter, setFilter] = useState("");
  const [myPhone, setMyPhone] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [masked, setMasked] = useState<{ parent: string | null; student: string | null }>({ parent: null, student: null });
  const [phoneMsg, setPhoneMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [savingPhones, startSavePhones] = useTransition();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<KioskStudent[]>([]);
  const [searching, startSearch] = useTransition();
  const [student, setStudent] = useState<KioskStudent | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [nameMsg, setNameMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [savingName, startSaveName] = useTransition();
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoMsg, setPhotoMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [savingPhoto, startSavePhoto] = useTransition();
  const [camera, setCamera] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastActivity = useRef(Date.now());

  const reset = useCallback(() => {
    setLevel(null);
    setRoster([]);
    setFilter("");
    setQuery("");
    setResults([]);
    setStudent(null);
    setNameMsg(null);
    setPhotoMsg(null);
    setPhoto(null);
    setCamera(false);
    setPhotoUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
  }, []);

  // Appareil partagé : on revient à l'accueil après 2 minutes sans activité.
  useEffect(() => {
    const touch = () => {
      lastActivity.current = Date.now();
    };
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity.current > IDLE_RESET_MS) reset();
    }, 10_000);
    return () => {
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      window.clearInterval(timer);
    };
  }, [reset]);

  useEffect(() => {
    if (student) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const t = window.setTimeout(() => {
      startSearch(async () => setResults(await kioskSearch(q)));
    }, 280);
    return () => window.clearTimeout(t);
  }, [query, student]);

  const openLevel = (l: KioskLevel) => {
    setLevel(l);
    setFilter("");
    setRoster([]);
    startRoster(async () => setRoster(await kioskLevelStudents(l.id)));
  };

  const shownRoster = filter.trim()
    ? roster.filter((s) => normalize(`${s.lastName} ${s.firstName} ${s.firstName} ${s.lastName} ${s.code}`).includes(normalize(filter.trim())))
    : roster;

  const studentButton = (s: KioskStudent) => (
    <li key={s.id}>
      <button type="button" className="ks-result" onClick={() => choose(s)}>
        <span className="ks-avatar"><UserRound size={20} /></span>
        <span className="ks-result-text">
          <strong>{s.lastName} {s.firstName}</strong>
          <span>{s.code} · {s.levelName}</span>
        </span>
        {s.hasPhoto ? <span className="ks-badge"><Check size={14} /> Photo</span> : <span className="ks-badge is-missing">Sans photo</span>}
      </button>
    </li>
  );

  /** Retour à la liste du groupe (ou aux groupes si l'élève venait de la recherche). */
  const backToList = () => {
    setStudent(null);
    setNameMsg(null);
    setPhotoMsg(null);
    setPhoto(null);
    setCamera(false);
    setPhotoUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    if (level) startRoster(async () => setRoster(await kioskLevelStudents(level.id)));
  };

  const choose = (s: KioskStudent) => {
    setMyPhone("");
    setParentPhone("");
    setPhoneMsg(null);
    setMasked({ parent: null, student: null });
    void kioskContact(s.id).then(setMasked);
    setStudent(s);
    setFirstName(s.firstName);
    setLastName(s.lastName);
    setNameMsg(null);
    setPhotoMsg(null);
  };

  const usePhoto = async (blob: Blob) => {
    setCamera(false);
    setPhotoMsg(null);
    try {
      const jpeg = await toJpeg(blob);
      setPhoto(jpeg);
      setPhotoUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(jpeg);
      });
      // Enregistrée tout de suite : rien ne se perd si l'élève clique « J'ai terminé ».
      savePhoto(jpeg);
    } catch {
      setPhotoMsg({ error: "Cette image ne peut pas être lue. Essayez une autre photo." });
    }
  };

  const openCamera = () => {
    if (typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function") setCamera(true);
    else fileRef.current?.click();
  };

  const saveName = () =>
    startSaveName(async () => {
      if (!student) return;
      const res = await kioskSaveName(student.id, firstName, lastName);
      setNameMsg(res);
      if (res.ok) setStudent({ ...student, firstName: firstName.trim(), lastName: lastName.trim() });
    });

  const photoSaved = useRef(false);
  const savePhoto = (blob?: Blob) =>
    startSavePhoto(async () => {
      const file = blob ?? photo;
      if (!student || !file) return;
      photoSaved.current = false;
      const data = new FormData();
      data.set("student_id", student.id);
      data.set("photo", new File([file], "photo.jpg", { type: "image/jpeg" }));
      const res = await kioskSavePhoto(data);
      setPhotoMsg(res);
      if (res.ok) {
        photoSaved.current = true;
        setStudent((cur) => (cur ? { ...cur, hasPhoto: true } : cur));
      }
    });

  const savePhones = () =>
    startSavePhones(async () => {
      if (!student) return;
      const res = await kioskSavePhones(student.id, myPhone, parentPhone);
      setPhoneMsg(res);
      if (res.ok) {
        setMyPhone("");
        setParentPhone("");
        setMasked(await kioskContact(student.id));
      }
    });

  const [finishing, startFinish] = useTransition();
  const [finishMsg, setFinishMsg] = useState<string | null>(null);
  /** « J'ai terminé » : enregistre ce qui ne l'est pas encore, puis revient à l'accueil. */
  const finish = () =>
    startFinish(async () => {
      setFinishMsg(null);
      if (!student) return reset();
      if (firstName.trim() !== student.firstName || lastName.trim() !== student.lastName) {
        const res = await kioskSaveName(student.id, firstName, lastName);
        setNameMsg(res);
        if (res.error) {
          setFinishMsg("Ton nom n'a pas été enregistré : corrige-le puis réessaie.");
          return;
        }
      }
      if (myPhone.trim() || parentPhone.trim()) {
        const res = await kioskSavePhones(student.id, myPhone, parentPhone);
        setPhoneMsg(res);
        if (res.error) {
          setFinishMsg("Ton numéro n'a pas été enregistré : vérifie-le puis réessaie.");
          return;
        }
      }
      if (photo && !photoSaved.current) {
        const data = new FormData();
        data.set("student_id", student.id);
        data.set("photo", new File([photo], "photo.jpg", { type: "image/jpeg" }));
        const res = await kioskSavePhoto(data);
        setPhotoMsg(res);
        if (res.error) {
          setFinishMsg("Ta photo n'a pas été enregistrée : réessaie.");
          return;
        }
      }
      reset();
    });

  const nameChanged = student && (firstName.trim() !== student.firstName || lastName.trim() !== student.lastName);

  return (
    <div className="ks-page">
      <header className="ks-top">
        <div>
          <p className="ks-kicker">Excellence Elboukhari</p>
          <h1>Espace élèves</h1>
        </div>
        <form action={logoutAction}>
          <button type="submit" className="btn-ghost ks-logout"><LogOut size={16} /> Fermer la session</button>
        </form>
      </header>

      {!student && !level ? (
        <>
          <section className="ks-card">
            <h2>1. Choisis ton groupe</h2>
            <div className="ks-levels">
              {levels.map((l) => (
                <button key={l.id} type="button" className="ks-level" style={{ "--lc": l.color } as React.CSSProperties} onClick={() => openLevel(l)}>
                  <span className="ks-level-code">{l.code}</span>
                  <strong>{LEVEL_LABEL[l.code] ?? l.name}</strong>
                  <span className="ks-level-count"><Users size={14} /> {l.students} élève{l.students > 1 ? "s" : ""}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="ks-card ks-search">
            <h3>Ou cherche directement ton nom</h3>
            <label className="ks-search-box">
              <Search size={20} aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nom, prénom ou identifiant (ex. 1BAC-0014)"
                autoComplete="off"
                aria-label="Rechercher ma fiche"
              />
            </label>
            {searching ? <p className="ks-hint">Recherche…</p> : null}
            {!searching && query.trim().length >= 2 && results.length === 0 ? (
              <p className="ks-hint">Aucun élève trouvé. Vérifie l&apos;orthographe ou demande à l&apos;accueil.</p>
            ) : null}
            <ul className="ks-results">{results.map(studentButton)}</ul>
          </section>
        </>
      ) : !student && level ? (
        <section className="ks-card">
          <div className="ks-level-head">
            <button type="button" className="btn-ghost" onClick={() => { setLevel(null); setRoster([]); }}>
              <ArrowLeft size={16} /> Groupes
            </button>
            <h2 style={{ "--lc": level.color } as React.CSSProperties} className="ks-level-title">
              {LEVEL_LABEL[level.code] ?? level.name}
            </h2>
          </div>
          <p className="ks-lead">2. Touche ton nom.</p>
          <label className="ks-search-box">
            <Search size={20} aria-hidden="true" />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrer la liste…" autoComplete="off" aria-label="Filtrer la liste" />
          </label>
          {loadingRoster ? <p className="ks-hint">Chargement…</p> : null}
          {!loadingRoster && shownRoster.length === 0 ? <p className="ks-hint">Personne dans ce groupe avec ce nom.</p> : null}
          <ul className="ks-results">{shownRoster.map(studentButton)}</ul>
        </section>
      ) : student ? (
        <>
          <button type="button" className="btn-ghost ks-back" onClick={backToList}>
            <ArrowLeft size={18} /> {level ? `Retour à la liste ${LEVEL_LABEL[level.code] ?? level.name}` : "Retour aux groupes"}
          </button>
          <section className="ks-card ks-who">
            <div>
              <p className="ks-code">{student.code} · {student.levelName}</p>
              <h2>{student.lastName} {student.firstName}</h2>
            </div>
            <button type="button" className="btn-ghost" onClick={backToList}><X size={16} /> Ce n&apos;est pas moi</button>
          </section>

          <section className="ks-card">
            <h3>1. Mon nom</h3>
            <p className="ks-lead">Corrige ton nom s&apos;il est mal écrit.</p>
            <div className="ks-name-grid">
              <label className="field">Prénom<input value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={50} /></label>
              <label className="field">Nom<input value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={50} /></label>
            </div>
            <div className="ks-row">
              <button type="button" className="btn-blue" disabled={!nameChanged || savingName} onClick={saveName}>
                {savingName ? "Enregistrement…" : "Enregistrer mon nom"}
              </button>
              {nameMsg?.ok ? <span className="ks-ok"><Check size={16} /> {nameMsg.ok}</span> : null}
              {nameMsg?.error ? <span className="ks-error">{nameMsg.error}</span> : null}
            </div>
          </section>

          <section className="ks-card">
            <h3>2. Ma photo</h3>
            <p className="ks-lead">Visage bien éclairé, de face, sans lunettes de soleil.</p>
            {photoUrl ? (
              <div className="ks-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl} alt="Aperçu de ma photo" />
              </div>
            ) : null}
            <div className="ks-photo-choices">
              <button type="button" className="ks-choice" onClick={openCamera}>
                <Camera size={26} /> <strong>{photoUrl ? "Reprendre une photo" : "Prendre une photo"}</strong>
                <span>Avec la caméra, tout de suite</span>
              </button>
              <button type="button" className="ks-choice" onClick={() => fileRef.current?.click()}>
                <ImageUp size={26} /> <strong>Télécharger une photo</strong>
                <span>Depuis la galerie ou un fichier</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/*"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void usePhoto(file);
                  e.target.value = "";
                }}
              />
            </div>
            {savingPhoto ? <p className="ks-hint">Envoi de la photo…</p> : null}
            {photoMsg?.error && photo && !savingPhoto ? (
              <button type="button" className="btn-blue" onClick={() => savePhoto()}>Réessayer d&apos;envoyer la photo</button>
            ) : null}
            {photoMsg?.ok ? <p className="ks-ok"><Check size={16} /> {photoMsg.ok}</p> : null}
            {photoMsg?.error ? <p className="ks-error">{photoMsg.error}</p> : null}
          </section>

          <section className="ks-card">
            <h3>3. Mes numéros</h3>
            <p className="ks-lead">Pour que le centre puisse te joindre, toi ou tes parents.</p>
            <div className="ks-name-grid">
              <label className="field">
                Mon numéro
                <input type="tel" inputMode="tel" autoComplete="off" placeholder="06 12 34 56 78" value={myPhone} onChange={(e) => setMyPhone(e.target.value)} maxLength={20} />
                {masked.student ? <small className="ks-hint">Déjà enregistré : {masked.student}</small> : null}
              </label>
              <label className="field">
                Numéro d&apos;un parent
                <input type="tel" inputMode="tel" autoComplete="off" placeholder="06 12 34 56 78" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} maxLength={20} />
                {masked.parent ? <small className="ks-hint">Déjà enregistré : {masked.parent}</small> : null}
              </label>
            </div>
            <div className="ks-row">
              <button type="button" className="btn-blue" disabled={savingPhones || (!myPhone.trim() && !parentPhone.trim())} onClick={savePhones}>
                <Phone size={16} /> {savingPhones ? "Enregistrement…" : "Enregistrer mes numéros"}
              </button>
              {phoneMsg?.ok ? <span className="ks-ok"><Check size={16} /> {phoneMsg.ok}</span> : null}
              {phoneMsg?.error ? <span className="ks-error">{phoneMsg.error}</span> : null}
            </div>
          </section>

          {finishMsg ? <p className="ks-error ks-finish-msg">{finishMsg}</p> : null}
          <button type="button" className="btn-blue ks-done" onClick={finish} disabled={finishing || savingPhoto}>
            <Check size={18} /> {finishing || savingPhoto ? "Enregistrement…" : "J'ai terminé"}
          </button>
        </>
      ) : null}

      {camera ? <CameraCapture onCapture={(blob) => void usePhoto(blob)} onClose={() => setCamera(false)} /> : null}
    </div>
  );
}
