"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Search } from "lucide-react";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { parseWijdane, writeWijdane, type WijdaneGroup } from "@/lib/domain/wijdane";
import { fillWijdane, saveWijdane } from "@/lib/wijdane-actions";

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[أإآ]/g, "ا").toLowerCase();
const initials = (name: string) => name.split(" ").slice(0, 2).map((word) => word[0]).join("\u200c ");
const total = (groups: WijdaneGroup[]) => groups.reduce((sum, group) => sum + group.length, 0);

/** La clé dans un lien ou un code collé. */
const keyIn = (value: string) => /(?:^|cle=)\s*([0-9a-f]{32})\b/.exec(value.trim())?.[1];

function Editor({ groups, onClose }: { groups: WijdaneGroup[]; onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState(() => (groups.length ? writeWijdane(groups) : ""));
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [filling, startFilling] = useTransition();
  const fill = (key: string) => startFilling(async () => {
    setError(null);
    const result = await fillWijdane(key).catch(() => ({ error: "الليستة ما تسجلاتش. عاود." }));
    if (result.error) return setError(result.error);
    window.history.replaceState(null, "", window.location.pathname);
    router.refresh();
  });
  // Le lien « #cle=… » enregistre la première liste tout seul, même si la page était déjà ouverte.
  const empty = groups.length === 0;
  useEffect(() => {
    if (!empty) return;
    const open = () => {
      const key = keyIn(window.location.hash);
      if (key) fill(key);
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empty]);
  // Le code (ou le lien) collé dans la case marche aussi.
  const change = (value: string) => {
    setError(null);
    const key = empty ? keyIn(value) : undefined;
    setText(key ? "" : value);
    if (key) fill(key);
  };
  const read = useMemo(() => parseWijdane(text), [text]);
  const save = () => startSaving(async () => {
    const result = await saveWijdane(text).catch(() => ({ error: "الليستة ما تسجلاتش. عاود." }));
    if (result.error) return setError(result.error);
    onClose();
    router.refresh();
  });
  return (
    <section className="ch-block wj-edit">
      <h2>{filling ? "كندخلو السميات…" : groups.length ? "بدّل الليستة" : "حط الليستة ديال التلامذ"}</h2>
      <p id="wj-help">كل سمية فسطر. باش تبدا كروب جديد، كتب « الكروب 2 » بوحدها فسطر.</p>
      <textarea value={text} disabled={filling} onChange={(event) => change(event.target.value)} rows={12} aria-label="السميات" aria-describedby="wj-help" />
      <p className="wj-count" aria-live="polite">
        {read.length ? `غيتسجلو ${studentsInDarija(total(read))}: ${read.map((group, index) => `الكروب ${index + 1} فيه ${group.length}`).join("، ")}` : "مازال ما كاين حتى سمية."}
      </p>
      {error ? <p className="wj-error" role="alert">{error}</p> : null}
      <div className="wj-actions">
        <button type="button" className="ch-more" disabled={saving || filling || read.length === 0} onClick={save}>{saving ? "كنسجلو…" : "سجّل الليستة"}</button>
        {groups.length ? <button type="button" className="wj-plain" disabled={saving} onClick={onClose}>بلاش</button> : null}
      </div>
    </section>
  );
}

/** Les élèves de l'autre centre : on choisit un groupe ou on cherche un nom. */
export function WijdaneList({ groups }: { groups: WijdaneGroup[] }) {
  const [open, setOpen] = useState(0);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const wanted = plain(query.trim());
  const rows = groups.flatMap((group, groupIndex) => group.map((student, index) => ({ ...student, groupIndex, number: index + 1 })));
  // La recherche passe par tous les groupes.
  const shown = rows.filter((row) => (wanted ? plain(row.name).includes(wanted) : row.groupIndex === Math.min(open, groups.length - 1)));

  return (
    <>
      <section className="wj-hero">
        <div>
          <h2>وجدان أكاديمي</h2>
          <p>التلامذ اللي كتقري تما. ما داخلينش فالحساب ديال <bdi>Excellence</bdi>.</p>
        </div>
        {rows.length ? <p className="wj-total"><strong>{rows.length}</strong> {rows.length > 10 ? "تلميذ" : "تلامذ"}</p> : null}
      </section>

      {editing || groups.length === 0 ? <Editor groups={groups} onClose={() => setEditing(false)} /> : (
        <section className="ch-block is-in">
          <div className="wj-groups" role="group" aria-label="الكروبات">
            {groups.map((group, index) => (
              <button key={index} type="button" aria-pressed={!wanted && open === index} onClick={() => { setOpen(index); setQuery(""); }}>
                <strong>الكروب {index + 1}</strong>
                <span>{studentsInDarija(group.length)}</span>
              </button>
            ))}
          </div>
          <label className="wj-search">
            <Search size={22} aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="قلّب على تلميذ" aria-label="قلّب على تلميذ" autoComplete="off" />
          </label>
          {shown.length === 0 ? <p className="ch-date">ما لقينا حتى تلميذ بهاد السمية.</p> : (
            <ol className="wj-list" key={wanted ? "search" : open}>
              {shown.map((row, index) => (
                <li key={`${row.groupIndex}-${row.number}`} style={{ "--i": Math.min(index, 14) } as React.CSSProperties}>
                  <span className="wj-face" data-tone={row.number % 4} aria-hidden="true">{initials(row.name)}</span>
                  <span className="wj-name">
                    <strong><bdi>{row.name}</bdi></strong>
                    {row.check ? <small>تأكد من السمية</small> : wanted ? <small className="is-soft">الكروب {row.groupIndex + 1}</small> : null}
                  </span>
                  <b>{row.number}</b>
                </li>
              ))}
            </ol>
          )}
          <button type="button" className="wj-plain" onClick={() => { setEditing(true); setQuery(""); }}><Pencil size={18} aria-hidden="true" /> بدّل الليستة</button>
        </section>
      )}
    </>
  );
}
