"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ImageOff, Pencil, Phone, Search, Trash2, UserPlus } from "lucide-react";
import { Face, PhotoButton } from "@/components/centre-photo";
import { PaidChip, timesInDarija, type MonthView } from "@/components/centre-book";
import { KeepFresh } from "@/components/keep-fresh";
import { OptionButtons, OptionChange, OptionPicker } from "@/components/option-picker";
import { addStudents, deletePhoto, deleteStudent, importList, joinCentre, renameStudent, savePhones, saveStudent, type Result } from "@/lib/centre-actions";
import type { Access } from "@/lib/centres";
import { readList } from "@/lib/domain/centre-month";
import { plainName, type CentreStudent, type StudentOption } from "@/lib/domain/centres";
import { phoneToTelHref } from "@/lib/domain/teachers";

const spaced = (phone: string) => phone.replace(/(\d{2})(?=\d)/g, "$1 ");
const LOST: Result = { error: "ما تسجلش. شوف الأنترنيت وعاود." };

function Message({ result }: { result: Result | null }) {
  return <p className={result?.error ? "ct-msg is-error" : "ct-msg"} role="status">{result?.error ?? result?.ok ?? ""}</p>;
}

function AddBox({ access, first }: { access: Access; first: boolean }) {
  const [open, setOpen] = useState(first);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [many, setMany] = useState(false);
  const [option, setOption] = useState<StudentOption | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  // Une liste préparée, collée ici : les élèves entrent avec leur option et leur mois payé.
  const ready = access.by === "chouf" && text.includes("zid=") ? readList(text.slice(text.indexOf("zid=") + 4).trim()) : null;
  const add = () => startSaving(async () => {
    const next = await (ready ? importList(ready, access.by === "chouf" ? access.id : null) : addStudents(access, text, option)).catch(() => LOST);
    setResult(next);
    if (next.error) return;
    setText("");
    setMany(false);
    router.refresh();
    input.current?.focus();
  });
  if (!open) return <button type="button" className="ct-new" onClick={() => setOpen(true)}><UserPlus size={24} aria-hidden="true" /> زيد تلميذ</button>;
  return (
    <form className="ct-add" onSubmit={(event) => { event.preventDefault(); if (text.trim() && !saving) add(); }}>
      <label htmlFor="ct-new"><UserPlus size={24} aria-hidden="true" /> زيد تلميذ</label>
      {many ? <textarea id="ct-new" rows={7} value={text} onChange={(event) => setText(event.target.value)} placeholder="كل سمية فسطر" />
        : <input id="ct-new" ref={input} value={text} onChange={(event) => setText(event.target.value)} placeholder="السمية الكاملة" autoComplete="off" maxLength={access.by === "chouf" ? 30_000 : 80} />}
      <button type="submit" className="ct-main" disabled={saving || !text.trim()}>{saving ? "كنزيدو…" : ready ? `دخّل ${ready.names.length} تلميذ` : "زيد"}</button>
      <div className="ct-add-option">
        <span>Option</span>
        <OptionButtons value={option} onPick={(next) => setOption(next === option ? null : next)} />
      </div>
      <button type="button" className="ct-link" onClick={() => setMany(!many)}>{many ? "زيد غير واحد" : "زيد بزاف دقة وحدة"}</button>
      <Message result={result} />
    </form>
  );
}

function EditStudent({ access, student, base, onGone }: { access: Access; student: CentreStudent; base: string; onGone: (result: Result) => void }) {
  const router = useRouter();
  const [name, setName] = useState(student.name);
  const [phone, setPhone] = useState(student.phone ?? "");
  const [parent, setParent] = useState(student.parentPhone ?? "");
  const [sure, setSure] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  const act = (work: () => Promise<Result>, after?: (result: Result) => void) => startSaving(async () => {
    const next = await work().catch(() => LOST);
    setResult(next);
    if (next.error) return;
    after?.(next);
    router.refresh();
  });
  return (
    <div className="ct-edit">
      <div className="ct-edit-photo">
        <Face base={base} photo={student.photo} name={student.name} big />
        <div>
          <PhotoButton access={access} studentId={student.id} has={Boolean(student.photo)} onDone={(next) => { setResult(next); if (next.ok) router.refresh(); }} />
          {student.photo ? <button type="button" className="ct-link" disabled={saving} onClick={() => act(() => deletePhoto(access, student.id))}><ImageOff size={18} aria-hidden="true" /> مسح التصويرة</button> : null}
        </div>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); act(() => saveStudent(access, student.id, name, phone, parent)); }}>
        <label>السمية<input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} /></label>
        <label>نمرة التلميذ<input type="tel" dir="ltr" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="06 12 34 56 78" autoComplete="off" /></label>
        <label>نمرة الوالدين<input type="tel" dir="ltr" value={parent} onChange={(event) => setParent(event.target.value)} placeholder="06 12 34 56 78" autoComplete="off" /></label>
        <Message result={result} />
        <button type="submit" className="ct-main" disabled={saving}>{saving ? "كنسجلو…" : "سجّل"}</button>
      </form>
      {student.option ? <OptionChange access={access} studentId={student.id} name={student.name} value={student.option} onDone={setResult} /> : null}
      {sure ? (
        <div className="ct-sure" key="sure">
          <p>متأكد؟ غيتمسح <bdi>{student.name}</bdi> بالتصويرة والنمرة ديالو.</p>
          <button type="button" className="ct-danger" disabled={saving} onClick={() => act(() => deleteStudent(access, student.id), onGone)}>آه، مسحو</button>
          <button type="button" className="ct-plain" disabled={saving} onClick={() => setSure(false)}>لا، خليه</button>
        </div>
      ) : <button type="button" key="ask" className="ct-link is-red" onClick={() => setSure(true)}><Trash2 size={18} aria-hidden="true" /> مسح هاد التلميذ</button>}
    </div>
  );
}

/** La liste d'un centre : ajouter, corriger, retirer. La même pour son secrétariat et pour le propriétaire. */
export function CentreBoard({ access, students, base, month }: { access: Access; students: CentreStudent[]; base: string; month: MonthView }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [gone, setGone] = useState<Result | null>(null);
  const [filter, setFilter] = useState<StudentOption | "none" | null>(null);
  const wanted = plainName(query);
  const shown = students.map((student, index) => ({ student, number: index + 1 })).filter(({ student }) => !filter || (student.option ?? "none") === filter)
    .filter(({ student }) => plainName(student.name).includes(wanted) || (wanted.length > 2 && student.phone?.includes(wanted)));
  const paid = new Map(month.paid.map((row) => [row.id, row]));
  const absences = new Map(month.absences.map((row) => [row.id, row.days.length]));
  const count = (test: (student: CentreStudent) => unknown) => students.filter(test).length;
  return (
    <>
      <KeepFresh />
      <dl className="ct-stats">
        <div><dt>التلامذ</dt><dd>{students.length}</dd></div>
        <div><dt>دارو التصويرة</dt><dd>{count((student) => student.photo)}</dd></div>
        <div><dt>حطو النمرة</dt><dd>{count((student) => student.phone || student.parentPhone)}</dd></div>
      </dl>
      <AddBox access={access} first={students.length === 0} />
      <section className="ct-card">
        <label className="ct-search">
          <Search size={22} aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="قلّب على تلميذ" aria-label="قلّب على تلميذ" autoComplete="off" />
        </label>
        <div className="ct-filters" role="group" aria-label="Option">
          {([[null, "كاملين", students.length], ["svt", "SVT", count((student) => student.option === "svt")], ["pc", "PC", count((student) => student.option === "pc")], ["none", "ما ختاروش", count((student) => !student.option)]] as const).map(([id, label, total]) => (
            <button key={label} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} <b>{total}</b></button>
          ))}
        </div>
        <Message result={gone} />
        {shown.length === 0 ? <p className="ct-empty">{students.length ? (query ? "ما لقينا حتى تلميذ بهاد السمية." : "ما كاين حتى تلميذ هنا.") : "مازال ما كاين حتى تلميذ. زيد الأول من الفوق."}</p> : (
          <ol className="ct-list">
            {shown.map(({ student, number }) => {
              const phone = student.phone ?? student.parentPhone;
              const href = phone ? phoneToTelHref(phone) : null;
              return (
                <li key={student.id} className={open === student.id ? "is-open" : undefined}>
                  <div className="ct-row">
                    <Face base={base} photo={student.photo} name={student.name} number={number} />
                    <div className="ct-who">
                      <strong><bdi>{student.name}</bdi></strong>
                      {student.check ? <small className="is-check">تأكد من السمية</small> : null}
                      {phone && href ? <a href={href}><Phone size={15} aria-hidden="true" /> <bdi dir="ltr">{spaced(phone)}</bdi>{student.phone ? null : " (الوالدين)"}</a> : <small>بلا نمرة</small>}
                    </div>
                    <span className="ct-status">
                      <PaidChip paid={paid.get(student.id)} single={month.single} />
                      {absences.has(student.id) ? <em className="ct-chip is-absent">غاب {timesInDarija(absences.get(student.id)!)}</em> : null}
                    </span>
                  </div>
                  <div className="ct-foot">
                    <OptionPicker access={access} studentId={student.id} name={student.name} value={student.option} onDone={(result) => setGone(result.error ? result : null)} />
                    <button type="button" className="ct-open" aria-expanded={open === student.id} aria-label={`بدّل ${student.name}`} onClick={() => { setOpen(open === student.id ? null : student.id); setGone(null); }}>
                      <Pencil size={17} aria-hidden="true" /> بدّل
                    </button>
                  </div>
                  {open === student.id ? <EditStudent access={access} student={student} base={base} onGone={(result) => { setOpen(null); setGone(result); }} /> : null}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}

/** Un champ pour un nom : s'ajouter à la liste, ou corriger le sien. */
function NameForm({ start, label, action, save, onDone, onCancel }: {
  start: string; label: string; action: string; save: (name: string) => Promise<Result>; onDone: (result: Result) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(start);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  return (
    <form className="ct-name" onSubmit={(event) => {
      event.preventDefault();
      if (!name.trim() || saving) return;
      startSaving(async () => {
        const next = await save(name).catch(() => LOST);
        if (next.error) setResult(next);
        else onDone(next);
      });
    }}>
      <label>{label}
        <input value={name} onChange={(event) => setName(event.target.value)} dir="auto" maxLength={60} autoComplete="off" autoCapitalize="words" placeholder="السمية والكنية" autoFocus />
      </label>
      <Message result={result} />
      <button type="submit" className="ct-main" disabled={saving || !name.trim()}>{saving ? "كنسجلو…" : action}</button>
      <button type="button" className="ct-link" disabled={saving} onClick={onCancel}>بلاش</button>
    </form>
  );
}

export type SpaceStudent = { id: string; name: string; photo: string | null; option: StudentOption | null; hasPhone: boolean; hasParent: boolean };

/** L'espace des élèves : trouver son nom, mettre sa photo et son numéro. Les numéros des autres n'arrivent jamais ici. */
export function CentreSpace({ students, base }: { students: SpaceStudent[]; base: string }) {
  const access: Access = { by: "centre" };
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [me, setMe] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [nameResult, setNameResult] = useState<Result | null>(null);
  const [phone, setPhone] = useState("");
  const [parent, setParent] = useState("");
  const [optionResult, setOptionResult] = useState<Result | null>(null);
  const [photoResult, setPhotoResult] = useState<Result | null>(null);
  const [phoneResult, setPhoneResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  const student = students.find((item) => item.id === me);
  const choose = (id: string | null) => {
    setMe(id);
    setNaming(false);
    setNameResult(null);
    setPhone("");
    setParent("");
    setOptionResult(null);
    setPhotoResult(null);
    setPhoneResult(null);
    setQuery("");
    window.scrollTo({ top: 0 });
  };
  const savePhone = () => startSaving(async () => {
    const result = await savePhones(access, me!, phone, parent).catch(() => LOST);
    setPhoneResult(result);
    if (result.error) return;
    setPhone("");
    setParent("");
    router.refresh();
  });

  if (student) {
    return (
      <section className="ct-card ct-me">
        <Face base={base} photo={student.photo} name={student.name} big />
        {naming ? (
          <NameForm start={student.name} label="السمية ديالك (بالفرونسي ولا بالعربية)" action="سجّل السمية" save={(name) => renameStudent(access, student.id, name)}
            onDone={(result) => { setNaming(false); setNameResult(result); router.refresh(); }} onCancel={() => setNaming(false)} />
        ) : (
          <div className="ct-my-name">
            <h2><bdi>{student.name}</bdi></h2>
            <button type="button" className="ct-link" onClick={() => { setNaming(true); setNameResult(null); }}><Pencil size={18} aria-hidden="true" /> بدّل السمية</button>
            <Message result={nameResult} />
          </div>
        )}
        <PhotoButton access={access} studentId={student.id} has={Boolean(student.photo)} onDone={(result) => { setPhotoResult(result); if (result.ok) router.refresh(); }} />
        <Message result={photoResult} />
        <div className="ct-me-option">
          <h3>{student.option ? "Option ديالك مسجلة" : "شنو هي Option ديالك؟"}</h3>
          <OptionPicker access={access} studentId={student.id} name={student.name} value={student.option} big confirm onDone={setOptionResult} />
          <Message result={optionResult} />
        </div>
        <form onSubmit={(event) => { event.preventDefault(); savePhone(); }}>
          <label>النمرة ديالك {student.hasPhone ? <em><Check size={16} aria-hidden="true" /> مسجلة</em> : null}
            <input type="tel" dir="ltr" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder={student.hasPhone ? "كتب نمرة جديدة إلا تبدلات" : "06 12 34 56 78"} autoComplete="off" />
          </label>
          <label>نمرة الوالدين {student.hasParent ? <em><Check size={16} aria-hidden="true" /> مسجلة</em> : null}
            <input type="tel" dir="ltr" value={parent} onChange={(event) => setParent(event.target.value)} placeholder={student.hasParent ? "كتب نمرة جديدة إلا تبدلات" : "06 12 34 56 78"} autoComplete="off" />
          </label>
          <Message result={phoneResult} />
          <button type="submit" className="ct-main" disabled={saving || (!phone.trim() && !parent.trim())}>{saving ? "كنسجلو…" : "سجّل النمرة"}</button>
        </form>
        <button type="button" className="ct-plain" onClick={() => choose(null)}>ساليت</button>
      </section>
    );
  }
  const wanted = plainName(query);
  const shown = students.filter((item) => plainName(item.name).includes(wanted));
  return (
    <section className="ct-card">
      <h2>شكون نتا؟</h2>
      <p className="ct-help">قلّب على السمية ديالك وكليكي عليها.</p>
      <label className="ct-search">
        <Search size={22} aria-hidden="true" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="كتب السمية ديالك" aria-label="كتب السمية ديالك" autoComplete="off" />
      </label>
      {naming ? (
        <NameForm start={query} label="السمية ديالك (بالفرونسي ولا بالعربية)" action="زيد سميتي" save={(name) => joinCentre(access, name)}
          onDone={(result) => { choose(result.id ?? null); setNameResult(result); router.refresh(); }} onCancel={() => setNaming(false)} />
      ) : <button type="button" className="ct-plain ct-join" onClick={() => setNaming(true)}><UserPlus size={22} aria-hidden="true" /> ما لقيتيش سميتك؟ زيدها</button>}
      {shown.length === 0 ? <p className="ct-empty">ما لقيناش هاد السمية فالليستة.</p> : (
        <ul className="ct-list ct-pick">
          {shown.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => choose(item.id)}>
                <Face base={base} photo={item.photo} name={item.name} />
                <strong><bdi>{item.name}</bdi></strong>
                {item.photo && item.hasPhone && item.option ? <em><Check size={18} aria-hidden="true" /> سالا</em> : <span>باقي</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
