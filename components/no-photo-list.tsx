"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Camera, Check, Phone, Search } from "lucide-react";
import { updateStudentPhoto } from "@/lib/actions";
import { levelLabel, studentCode } from "@/lib/format";
import type { NoPhotoStudent } from "@/lib/data";

const plain = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function Row({ student, onDone }: { student: NoPhotoStudent; onDone: (name: string) => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const send = (file: File | undefined) => {
    if (!file) return;
    setError("");
    const form = new FormData();
    form.set("student_id", student.id);
    form.set("photo", file);
    start(async () => {
      try {
        const result = await updateStudentPhoto({}, form);
        if (result.error) return setError(result.error);
        onDone(student.name);
        window.dispatchEvent(new Event("ee:data-changed"));
        router.refresh();
      } catch {
        setError("التصويرة ما تسجلاتش. عاود.");
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  };
  return (
    <li className="pb-card np-card">
      <div className="pb-who">
        <span className="pb-face" style={{ ["--c" as string]: "#5b57a6", ["--bg" as string]: "#f1f0ff" }} aria-hidden="true"><Camera size={24} /></span>
        <div>
          <Link href={`/eleves/${student.id}`}><strong>{student.name}</strong></Link>
          <small>{levelLabel(student.levelCode)} · <bdi dir="ltr">{studentCode(student.id, student.levelCode)}</bdi></small>
        </div>
      </div>
      {student.classes.length > 0 ? <p className="np-classes">{student.classes.join("، ")}</p> : null}
      <p className="np-tags">
        <span>ما دايرش التصويرة</span>
        {student.studentPhone ? null : <span>ما زادش النمرة ديالو</span>}
        {student.parentPhone ? null : <span>نمرة الوالدين ناقصة</span>}
      </p>
      <div className="pb-actions">
        <button type="button" className="pb-paid np-add" disabled={pending} onClick={() => input.current?.click()}><Camera size={20} aria-hidden="true" /> {pending ? "كنسجلو…" : "زيد التصويرة"}</button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => send(event.target.files?.[0])} />
        {student.studentPhone || student.parentPhone ? <a className="btn-ghost" href={`tel:${student.studentPhone || student.parentPhone}`}><Phone size={17} aria-hidden="true" /> <bdi>{student.studentPhone || student.parentPhone}</bdi></a> : null}
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </li>
  );
}

/** Élèves sans photo, un niveau à la fois si on veut ; la liste se remet à jour toute seule. */
export function NoPhotoList({ students, levels }: { students: NoPhotoStudent[]; levels: { code: string; missing: number }[] }) {
  const [level, setLevel] = useState("");
  const [query, setQuery] = useState("");
  const [done, setDone] = useState("");
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(""), 5000);
    return () => clearTimeout(timer);
  }, [done]);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = students.filter((row) => (!level || row.levelCode === level) && words.every((word) => plain(`${row.name} ${row.classes.join(" ")}`).includes(word)));
  return (
    <>
      <div className="pb-filters">
        <label className="pb-search">
          <Search size={18} aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="قلّب على تلميذ ولا أستاذ…" aria-label="قلّب" />
        </label>
        <div className="pb-levels" role="group" aria-label="المستوى">
          {[{ code: "", missing: students.length }, ...levels.filter((row) => row.missing > 0)].map((row) => (
            <button key={row.code} type="button" aria-pressed={level === row.code} onClick={() => setLevel(row.code)}>{row.code ? levelLabel(row.code) : "كاملين"} <small>{row.missing}</small></button>
          ))}
        </div>
        <a className="btn-ghost" href={`/api/reports/sans-photo${level ? `?niveau=${encodeURIComponent(level)}` : ""}`}>هبّط السميات PDF</a>
      </div>
      {found.length === 0 ? <p className="muted">ما لقينا حتى تلميذ.</p> : <ul className="pb-list">{found.map((row) => <Row key={row.id} student={row} onDone={setDone} />)}</ul>}
      {done ? <div className="pb-toast" role="status"><span className="pb-toast-icon" aria-hidden="true"><Check size={26} /></span><p><strong>{done}</strong> التصويرة تسجلات</p></div> : null}
    </>
  );
}
