"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Coins, Copy, KeyRound, Plus, Users } from "lucide-react";
import { addCentre, changeCentreName, changePrices, importList, newPassword, removeCentre, type Result } from "@/lib/centre-actions";
import type { Access } from "@/lib/centres";
import { readList, type CentreList, type Prices } from "@/lib/domain/centre-month";
import { plainName } from "@/lib/domain/centres";

const LOST: Result = { error: "ما تسجلش. شوف الأنترنيت وعاود." };

/** Un lien « #zid=… » apporte une liste : la personne la vérifie, puis l'ajoute d'un clic. Les noms restent dans le lien. */
export function ImportList({ centres }: { centres: { id: string; name: string }[] }) {
  const router = useRouter();
  const [list, setList] = useState<CentreList | null>(null);
  const [into, setInto] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  useEffect(() => {
    const read = () => {
      const found = window.location.hash.startsWith("#zid=") ? readList(window.location.hash.slice(5)) : null;
      if (!found) return;
      const first = plainName(found.name).split(" ").find((word) => word.length > 2 && word !== "centre") ?? plainName(found.name);
      setList(found);
      setInto(centres.find((centre) => plainName(centre.name).includes(first))?.id ?? "");
      setResult(null);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
    // Lu à l'ouverture et quand le lien change, pas à chaque rafraîchissement de la liste.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!list) return null;
  const add = () => startSaving(async () => {
    const next = await importList(list, into || null).catch(() => LOST);
    setResult(next);
    if (next.id) router.replace(`/chouf/centre/${next.id}${list.month ? `?v=khlas&mois=${list.month}` : ""}`);
  });
  return (
    <section className="ct-card ct-import">
      <h2><Users size={26} aria-hidden="true" /> <bdi>{list.name}</bdi></h2>
      <p>{list.names.length} تلميذ{list.option ? ` · ${list.option.toUpperCase()}` : ""}{list.month && list.price ? ` · خلصو شهر ${Number(list.month.slice(5))} · ${list.price} درهم للواحد` : ""}</p>
      <details><summary>شوف السميات</summary><ol>{list.names.map((name) => <li key={name}><bdi>{name}</bdi></li>)}</ol></details>
      <label>فين ندخلهم؟
        <select value={into} onChange={(event) => setInto(event.target.value)}>
          <option value="">Centre جديد: {list.name}</option>
          {centres.map((centre) => <option key={centre.id} value={centre.id}>{centre.name}</option>)}
        </select>
      </label>
      <button type="button" className="ct-main" disabled={saving} onClick={add}>{saving ? "كندخلوهم… تسنى شوية" : `دخل ${list.names.length} تلميذ`}</button>
      <p className={result?.error ? "ct-msg is-error" : "ct-msg"} role="status">{result?.error ?? result?.ok ?? ""}</p>
    </section>
  );
}

export function AddCentre() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  const add = () => startSaving(async () => {
    const next = await addCentre(name).catch(() => LOST);
    setResult(next);
    if (next.id) router.push(`/chouf/centre/${next.id}`);
  });
  return (
    <form className="ct-add" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !saving) add(); }}>
      <label htmlFor="ct-centre"><Plus size={24} aria-hidden="true" /> زيد Centre جديد</label>
      <input id="ct-centre" value={name} onChange={(event) => setName(event.target.value)} placeholder="السمية ديالو" autoComplete="off" maxLength={60} />
      <button type="submit" className="ct-main" disabled={saving || !name.trim()}>{saving ? "كنزيدو…" : "زيد"}</button>
      <p className={result?.error ? "ct-msg is-error" : "ct-msg"} role="status">{result?.error ?? result?.ok ?? ""}</p>
    </form>
  );
}

function Account({ access, role, email, password, centre }: { access: Access; role: "staff" | "eleve"; email: string; password: string | null; centre: string }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [sure, setSure] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  const copy = async () => {
    const text = `${centre}\nالسيت: ${window.location.origin}/login\nالإيميل: ${email}\nالمودباس: ${password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setResult({ error: "ما تكوباش. كوبيه بيدك." });
    }
  };
  const renew = (chosen?: string) => startSaving(async () => {
    const next = await newPassword(access, role, chosen).catch(() => LOST);
    setResult(next);
    if (next.error) return;
    setSure(false);
    setText("");
    router.refresh();
  });
  return (
    <div className="ct-account">
      <h3>{role === "staff" ? <KeyRound size={22} aria-hidden="true" /> : <Users size={22} aria-hidden="true" />} {role === "staff" ? "الادمين ديال هاد Centre" : "كاع التلامذ"}</h3>
      <p>{role === "staff" ? "كيزيد ويبدّل التلامذ. عطيه غير للادمين." : "كونط واحد ليهم كاملين: كيديرو السمية، التصويرة، Option والنمرة."}</p>
      <dl>
        <div><dt>الإيميل</dt><dd><bdi dir="ltr">{email}</bdi></dd></div>
        <div><dt>المودباس</dt><dd><bdi dir="ltr">{password ?? "بدّلو باش يبان"}</bdi></dd></div>
      </dl>
      <button type="button" className="ct-main" disabled={!password} onClick={copy}>{copied ? <><Check size={20} aria-hidden="true" /> تكوبا</> : <><Copy size={20} aria-hidden="true" /> كوبي وصيفطو</>}</button>
      {sure ? (
        <form className="ct-pass" key="sure" onSubmit={(event) => { event.preventDefault(); if (text.trim() && !saving) renew(text); }}>
          <label>كتب المودباس اللي بغيتي
            <input dir="ltr" value={text} onChange={(event) => setText(event.target.value)} maxLength={40} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
          <small>6 ديال الحروف ولا الأرقام على الأقل. القديم غيوقف، واللي داخلين بيه غيخرجو.</small>
          <button type="submit" className="ct-main" disabled={saving || !text.trim()}>{saving ? "كنبدلو…" : "سجّل المودباس"}</button>
          <button type="button" className="ct-link" disabled={saving} onClick={() => renew()}>ختار ليا واحد صعيب</button>
          <button type="button" className="ct-link" disabled={saving} onClick={() => { setSure(false); setResult(null); }}>بلاش</button>
        </form>
      ) : <button type="button" key="ask" className="ct-link" onClick={() => { setSure(true); setResult(null); }}>بدّل المودباس</button>}
      <p className={result?.error ? "ct-msg is-error" : "ct-msg"} role="status">{result?.error ?? result?.ok ?? ""}</p>
    </div>
  );
}

/** Les deux prix, vus et changés par le propriétaire seulement. */
export function CentrePrices({ access, prices }: { access: Access; prices: Prices }) {
  const router = useRouter();
  const [pack, setPack] = useState(prices.pack ? String(prices.pack) : "");
  const [solo, setSolo] = useState(prices.solo ? String(prices.solo) : "");
  const [result, setResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  const field = (label: string, value: string, set: (value: string) => void) => (
    <label>{label} (درهم)<input inputMode="numeric" dir="ltr" value={value} onChange={(event) => set(event.target.value.replace(/\D/g, "").slice(0, 4))} autoComplete="off" /></label>
  );
  return (
    <details className="ct-card ct-accounts">
      <summary><Coins size={22} aria-hidden="true" /> الثمن ديال الشهر</summary>
      <form className="ct-prices" onSubmit={(event) => {
        event.preventDefault();
        startSaving(async () => {
          const next = await changePrices(access, prices.single ? 0 : Number(pack), Number(solo)).catch(() => LOST);
          setResult(next);
          if (next.ok) router.refresh();
        });
      }}>
        {prices.single ? null : field("PACK", pack, setPack)}
        {field(prices.single ? "الثمن ديال تلميذ واحد" : "SANS PACK", solo, setSolo)}
        <button type="submit" className="ct-main" disabled={saving || !solo}>{saving ? "كنسجلو…" : "سجّل الثمن"}</button>
        <p className={result?.error ? "ct-msg is-error" : "ct-msg"} role="status">{result?.error ?? result?.ok ?? (prices.single ? "نتا بوحدك كتشوف الثمن." : "نتا بوحدك كتشوف الثمن. إلا ما كاينش PACK، خلي PACK خاوي.")}</p>
      </form>
    </details>
  );
}

/** Les deux comptes d'un centre, à donner. Visible seulement dans « شوف ». */
export function CentreAccounts({ access, centre, staff, eleve, empty }: {
  access: Access; centre: string; staff: { email: string; password: string | null }; eleve: { email: string; password: string | null }; empty: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(centre);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, startSaving] = useTransition();
  return (
    <details className="ct-card ct-accounts">
      <summary><KeyRound size={22} aria-hidden="true" /> الإيميلات والمودباسات</summary>
      <div className="ct-two">
        <Account access={access} role="staff" centre={centre} {...staff} />
        <Account access={access} role="eleve" centre={centre} {...eleve} />
      </div>
      <form className="ct-rename" onSubmit={(event) => {
        event.preventDefault();
        startSaving(async () => {
          const next = await changeCentreName(access, name).catch(() => LOST);
          setResult(next);
          if (next.ok) router.refresh();
        });
      }}>
        <label>السمية ديال هاد Centre<input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} /></label>
        <button type="submit" className="ct-plain" disabled={saving || !name.trim() || name.trim() === centre}>بدّل السمية</button>
        {empty ? <button type="button" className="ct-link is-red" disabled={saving} onClick={() => startSaving(async () => {
          const next = await removeCentre(access).catch(() => LOST);
          setResult(next);
          if (next.ok) router.push("/chouf/centres");
        })}>مسح هاد Centre</button> : null}
        <p className={result?.error ? "ct-msg is-error" : "ct-msg"} role="status">{result?.error ?? result?.ok ?? ""}</p>
      </form>
    </details>
  );
}
