"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, Camera, Check, Phone, ImageUp, LogOut, Search, UserRound, Users, X } from "lucide-react";
import { SlotButtons } from "@/components/slot-picker";
import { kioskInfo, kioskLevelStudents, kioskSaveName, kioskSavePhones, kioskSavePhoto, kioskSaveSlot, kioskSearch, type KioskInfo, type KioskLevel, type KioskStudent } from "@/lib/kiosk-actions";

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
      .catch(() => setError("الكاميرا ما خداماش. خليها تخدم ولا هبّط تصويرة."));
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
    <div className="ks-camera" role="dialog" aria-modal="true" aria-label="تصوّر">
      <div className="ks-camera-frame">
        {error ? <p className="ks-camera-error">{error}</p> : <video ref={videoRef} playsInline muted />}
        <span className="ks-camera-guide" aria-hidden="true" />
      </div>
      <div className="ks-camera-actions">
        <button type="button" className="btn-ghost" onClick={onClose}><X size={18} /> لغي</button>
        {error ? null : (
          <button type="button" className="ks-shutter" onClick={shoot} aria-label="تصوّر">
            <span />
          </button>
        )}
      </div>
    </div>
  );
}

const LEVEL_LABEL: Record<string, string> = {
  "3AC": "الثالثة إعدادي",
  TCS: "الجذع المشترك",
  "1BAC": "الأولى باك",
  "2BAC": "الثانية باك",
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** La photo de l'élève, ou un dessin s'il n'en a pas (ou si elle ne s'ouvre pas). */
function Avatar({ src, big }: { src: string | null; big?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={big ? "ks-avatar is-big" : "ks-avatar"}>
      {src && src !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading={big ? "eager" : "lazy"} onError={() => setBroken(src)} />
      ) : <UserRound size={big ? 44 : 22} aria-hidden="true" />}
    </span>
  );
}

const Todo = () => <span className="ks-badge is-missing">باقي</span>;

export function KioskSpace({ logoutAction, levels }: { logoutAction: () => Promise<void>; levels: KioskLevel[] }) {
  const [level, setLevel] = useState<KioskLevel | null>(null);
  const [roster, setRoster] = useState<KioskStudent[]>([]);
  const [loadingRoster, startRoster] = useTransition();
  const [filter, setFilter] = useState("");
  const [myPhone, setMyPhone] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [info, setInfo] = useState<(KioskInfo & { studentId: string }) | null>(null);
  const [infoFailed, setInfoFailed] = useState<string | null>(null);
  const [changing, setChanging] = useState<{ student?: boolean; parent?: boolean }>({});
  // Change après chaque nouvelle photo, pour ne jamais montrer l'ancienne.
  const [photoVersion, setPhotoVersion] = useState(() => Date.now());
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
  const [slotMsg, setSlotMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [savingSlot, startSaveSlot] = useTransition();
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

  const photoSrc = (s: KioskStudent, thumb: boolean) =>
    s.hasPhoto ? `/espace-eleves/photo/${s.id}?${thumb ? "size=thumb&" : ""}v=${photoVersion}` : null;

  const studentButton = (s: KioskStudent) => (
    <li key={s.id}>
      <button type="button" className="ks-result" onClick={() => choose(s)}>
        <Avatar src={photoSrc(s, true)} />
        <span className="ks-result-text">
          <strong>{s.lastName} {s.firstName}</strong>
          <span>{s.code}</span>
        </span>
        {s.hasPhoto ? <span className="ks-badge"><Check size={14} /> التصويرة</span> : <span className="ks-badge is-missing">بلا تصويرة</span>}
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

  const loadInfo = async (id: string) => {
    setInfoFailed(null);
    const next = await kioskInfo(id).catch(() => null);
    if (next) setInfo({ ...next, studentId: id });
    else setInfoFailed(id);
  };

  const choose = (s: KioskStudent) => {
    setMyPhone("");
    setParentPhone("");
    setPhoneMsg(null);
    setChanging({});
    setSlotMsg(null);
    setFinishMsg(null);
    setInfo(null);
    void loadInfo(s.id);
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
      setPhotoMsg({ error: "هاد التصويرة ما تحلاتش. جرب وحدة أخرى." });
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
        setPhotoVersion(Date.now());
        setStudent((cur) => (cur ? { ...cur, hasPhoto: true } : cur));
      }
    });

  const saveSlot = (slotId: string) =>
    startSaveSlot(async () => {
      if (!student) return;
      const res = await kioskSaveSlot(student.id, slotId);
      setSlotMsg(res);
      if (res.ok) setInfo((now) => (now?.studentId === student.id ? { ...now, current: slotId } : now));
    });

  const savePhones = () =>
    startSavePhones(async () => {
      if (!student) return;
      const res = await kioskSavePhones(student.id, myPhone, parentPhone);
      setPhoneMsg(res);
      if (res.ok) {
        setMyPhone("");
        setParentPhone("");
        setChanging({});
        await loadInfo(student.id);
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
          setFinishMsg("السمية ما تسجلاتش: صححها وعاود.");
          return;
        }
      }
      if (myPhone.trim() || parentPhone.trim()) {
        const res = await kioskSavePhones(student.id, myPhone, parentPhone);
        setPhoneMsg(res);
        if (res.error) {
          setFinishMsg("النمرة ما تسجلاتش: تأكد منها وعاود.");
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
          setFinishMsg("التصويرة ما تسجلاتش: عاود.");
          return;
        }
      }
      reset();
    });

  const mine = info && info.studentId === student?.id ? info : null;
  const phoneField = (kind: "student" | "parent", label: string, saved: string | null, value: string, set: (v: string) => void) =>
    saved && !changing[kind] ? (
      <div className="ks-saved">
        <span><Check size={18} aria-hidden="true" /> {label} <bdi dir="ltr">{saved}</bdi></span>
        <button type="button" className="btn-ghost" onClick={() => setChanging((now) => ({ ...now, [kind]: true }))}>بدّل</button>
      </div>
    ) : (
      <label className="field">
        {label}
        <input type="tel" inputMode="tel" dir="ltr" autoComplete="off" placeholder="06 12 34 56 78" value={value} onChange={(e) => set(e.target.value)} maxLength={20} />
      </label>
    );
  const nameChanged = student && (firstName.trim() !== student.firstName || lastName.trim() !== student.lastName);

  return (
    <div className="ks-page">
      <header className="ks-top">
        <div>
          <p className="ks-kicker">Excellence Elboukhari</p>
          <h1>فضاء التلاميذ</h1>
        </div>
        <form action={logoutAction}>
          <button type="submit" className="btn-ghost ks-logout"><LogOut size={16} /> خرج</button>
        </form>
      </header>

      {!student && !level ? (
        <>
          <section className="ks-card">
            <h2>1. ختار المستوى ديالك</h2>
            <div className="ks-levels">
              {levels.map((l) => (
                <button key={l.id} type="button" className="ks-level" style={{ "--lc": l.color } as React.CSSProperties} onClick={() => openLevel(l)}>
                  <span className="ks-level-code">{l.code}</span>
                  <strong>{LEVEL_LABEL[l.code] ?? l.name}</strong>
                  <span className="ks-level-count"><Users size={14} /> {l.students} تلميذ</span>
                </button>
              ))}
            </div>
          </section>
          <section className="ks-card ks-search">
            <h3>ولا قلّب على سميتك</h3>
            <label className="ks-search-box">
              <Search size={20} aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="السمية ولا الكود (مثلا 1BAC-0014)"
                autoComplete="off"
                aria-label="قلّب عليا"
              />
            </label>
            {searching ? <p className="ks-hint">كنقلبو…</p> : null}
            {!searching && query.trim().length >= 2 && results.length === 0 ? (
              <p className="ks-hint">ما لقيناكش. شوف الكتابة ولا سول الاستقبال.</p>
            ) : null}
            <ul className="ks-results">{results.map(studentButton)}</ul>
          </section>
        </>
      ) : !student && level ? (
        <section className="ks-card">
          <div className="ks-level-head">
            <button type="button" className="btn-ghost" onClick={() => { setLevel(null); setRoster([]); }}>
              <ArrowLeft size={16} /> الكروبات
            </button>
            <h2 style={{ "--lc": level.color } as React.CSSProperties} className="ks-level-title">
              {LEVEL_LABEL[level.code] ?? level.name}
            </h2>
          </div>
          <p className="ks-lead">2. كليكي على سميتك.</p>
          <label className="ks-search-box">
            <Search size={20} aria-hidden="true" />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="قلّب فاللائحة…" autoComplete="off" aria-label="قلّب فاللائحة" />
          </label>
          {loadingRoster ? <p className="ks-hint">صبر شوية…</p> : null}
          {!loadingRoster && shownRoster.length === 0 ? <p className="ks-hint">ما كاين حتى واحد بهاد السمية.</p> : null}
          <ul className="ks-results">{shownRoster.map(studentButton)}</ul>
        </section>
      ) : student ? (
        <>
          <button type="button" className="btn-ghost ks-back" onClick={backToList}>
            <ArrowLeft size={18} /> {level ? `رجع للائحة ${LEVEL_LABEL[level.code] ?? level.name}` : "رجع للمستويات"}
          </button>
          <section className="ks-card ks-who">
            <Avatar big src={photoUrl ?? photoSrc(student, false)} />
            <div className="ks-who-text">
              <p className="ks-code">{student.code}</p>
              <h2>{student.lastName} {student.firstName}</h2>
            </div>
            <button type="button" className="btn-ghost" onClick={backToList}><X size={16} /> ماشي أنا</button>
          </section>

          {infoFailed === student.id ? (
            <section className="ks-card">
              <p className="ks-error">الكروب والنمر ما بانوش.</p>
              <button type="button" className="btn-blue" onClick={() => void loadInfo(student.id)}>عاود</button>
            </section>
          ) : !mine ? <section className="ks-card"><p className="ks-hint">صبر شوية…</p></section> : null}

          {mine && mine.slots.length > 0 ? (
            <section className="ks-card">
              <h3>شمن كروب كتقرا فيه <bdi>{mine.slots[0].subjectCode}</bdi>؟ {!mine.current ? <Todo /> : null}</h3>
              <p className="ks-lead">كليكي على الوقت اللي كتقرا فيه.</p>
              <SlotButtons slots={mine.slots} value={mine.current} onPick={saveSlot} disabled={savingSlot} />
              {savingSlot ? <p className="ks-hint">كنسجلو…</p> : null}
              {!savingSlot && slotMsg?.ok ? <p className="ks-ok"><Check size={16} /> {slotMsg.ok}</p> : null}
              {!savingSlot && slotMsg?.error ? <p className="ks-error">{slotMsg.error}</p> : null}
            </section>
          ) : mine?.missingSubject ? (
            <section className="ks-card">
              <h3>الكروب ديال <bdi>{mine.missingSubject}</bdi></h3>
              <p className="ks-lead">نتا ما مسجلش فـ <bdi>{mine.missingSubject}</bdi>. إلا كتقراها، قولها للاستقبال باش يزيدوها ليك.</p>
            </section>
          ) : null}

          {mine ? (
          <section className="ks-card">
            <h3>النمر ديالي {!mine.studentPhone || !mine.parentPhone ? <Todo /> : null}</h3>
            <p className="ks-lead">باش السنتر يقدر يعيط ليك ولا للوالدين.</p>
            {phoneField("student", "نمرتي", mine.studentPhone, myPhone, setMyPhone)}
            {phoneField("parent", "نمرة الوالدين", mine.parentPhone, parentPhone, setParentPhone)}
            <div className="ks-row">
              {!mine.studentPhone || !mine.parentPhone || changing.student || changing.parent ? (
                <button type="button" className="btn-blue" disabled={savingPhones || (!myPhone.trim() && !parentPhone.trim())} onClick={savePhones}>
                  <Phone size={16} /> {savingPhones ? "كنسجلو…" : "سجّل النمر"}
                </button>
              ) : null}
              {phoneMsg?.ok ? <span className="ks-ok"><Check size={16} /> {phoneMsg.ok}</span> : null}
              {phoneMsg?.error ? <span className="ks-error">{phoneMsg.error}</span> : null}
            </div>
          </section>
          ) : null}

          <section className="ks-card">
            <h3>تصويرتي {!student.hasPhoto ? <Todo /> : null}</h3>
            <p className="ks-lead">الوجه باين مزيان وبلا نضاضر الشمس.</p>
            <div className="ks-photo-choices">
              <button type="button" className="ks-choice" onClick={openCamera}>
                <Camera size={26} /> <strong>{student.hasPhoto ? "بدّل التصويرة" : photoUrl ? "عاود تصوّر" : "تصوّر"}</strong>
                <span>بالكاميرا دابا</span>
              </button>
              <button type="button" className="ks-choice" onClick={() => fileRef.current?.click()}>
                <ImageUp size={26} /> <strong>هبّط تصويرة</strong>
                <span>من التصاور ديال التيليفون</span>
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
            {savingPhoto ? <p className="ks-hint">كنصيفطو التصويرة…</p> : null}
            {photoMsg?.error && photo && !savingPhoto ? (
              <button type="button" className="btn-blue" onClick={() => savePhoto()}>عاود صيفط التصويرة</button>
            ) : null}
            {photoMsg?.ok ? <p className="ks-ok"><Check size={16} /> {photoMsg.ok}</p> : null}
            {photoMsg?.error ? <p className="ks-error">{photoMsg.error}</p> : null}
          </section>

          <section className="ks-card">
            <h3>سميتي</h3>
            <p className="ks-lead">صحح سميتك إلا كانت مكتوبة غلط.</p>
            <div className="ks-name-grid">
              <label className="field">السمية<input value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={50} /></label>
              <label className="field">السمية العائلية<input value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={50} /></label>
            </div>
            <div className="ks-row">
              <button type="button" className="btn-blue" disabled={!nameChanged || savingName} onClick={saveName}>
                {savingName ? "كنسجلو…" : "سجّل سميتي"}
              </button>
              {nameMsg?.ok ? <span className="ks-ok"><Check size={16} /> {nameMsg.ok}</span> : null}
              {nameMsg?.error ? <span className="ks-error">{nameMsg.error}</span> : null}
            </div>
          </section>

          {finishMsg ? <p className="ks-error ks-finish-msg">{finishMsg}</p> : null}
          <button type="button" className="btn-blue ks-done" onClick={finish} disabled={finishing || savingPhoto || savingSlot}>
            <Check size={18} /> {finishing || savingPhoto ? "كنسجلو…" : "ساليت"}
          </button>
        </>
      ) : null}

      {camera ? <CameraCapture onCapture={(blob) => void usePhoto(blob)} onClose={() => setCamera(false)} /> : null}
    </div>
  );
}
