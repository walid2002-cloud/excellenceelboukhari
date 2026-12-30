"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, UserPlus } from "lucide-react";
import { changed, NextPayPick, NextPayTag } from "@/components/next-due";
import { placeStudent } from "@/lib/actions";
import type { EnteredRow } from "@/lib/data";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { formatDh, levelLabel } from "@/lib/format";

const num = (month: string) => Number(month.slice(5, 7));

/** Un élève : son mois (et celui de son argent), puis quand il revient payer. Un clic suffit, tout est enregistré. */
function Entered({ row }: { row: EnteredRow }) {
  const router = useRouter();
  const [picked, setPicked] = useState("");
  const [message, setMessage] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const month = row.months.length === 1 ? row.months[0] : null;
  const place = (to: string) => {
    setPicked(to);
    setMessage({});
    start(async () => {
      const result = await placeStudent({ studentId: row.id, from: month!, to }).catch(() => ({ error: "الكونيكسيون تقطعات. عاود." }));
      setMessage(result);
      if (!result.error) changed(router);
    });
  };
  return (
    <li className="wh-row">
      <div className="wh-who">
        <span className="wh-face" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {row.photo ? <img src={`/api/photos/${row.id}?size=thumb&v=${encodeURIComponent(row.photo)}`} alt="" loading="lazy" /> : row.name.slice(0, 1)}
        </span>
        <p>
          <Link href={`/eleves/${row.id}`}><strong><bdi>{row.name}</bdi></strong></Link>
          <small>{levelLabel(row.levelCode, "ar")}{row.isNew ? " · جديد" : ""}</small>
        </p>
        <b className={row.given > 0 ? "wh-given" : "wh-given is-none"}>{row.free ? "Gratuit" : row.given > 0 ? `عطى ${formatDh(row.given)}` : "ما خلّصش"}</b>
      </div>
      {row.free ? null : (
        <div className="wh-ask">
          <div>
            <h3><i>1</i> {row.given > 0 ? "هو وفلوسو فشمن شهر؟" : "يبدا من شمن شهر؟"}</h3>
            {month ? (
              <div className="wh-pick" role="group" aria-label={`الشهر ديال ${row.name}`}>
                {row.choices.map((choice) => (
                  <button key={choice} type="button" aria-pressed={choice === month} aria-busy={pending && picked === choice} disabled={pending} onClick={() => place(choice)}><b>شهر {num(choice)}</b></button>
                ))}
              </div>
            ) : <p className="wh-many">خلّص شهور {row.months.map(num).join(" و ")}. <Link href={`/eleves/${row.id}`}>حل الفيش باش تبدّل</Link></p>}
            {message.ok ? <p className="wh-ok" role="status"><Check size={18} aria-hidden="true" /> {message.ok}</p> : null}
            {message.error ? <p className="form-error" role="alert">{message.error}</p> : null}
          </div>
          {row.next ? (
            <div>
              <h3><i>2</i> امتى يعاود يخلّص؟</h3>
              <NextPayPick studentId={row.id} next={row.next} />
            </div>
          ) : null}
        </div>
      )}
      {row.next ? <NextPayTag next={row.next} /> : null}
    </li>
  );
}

const FIRST = 5;

/** Accueil : « voici ceux qui sont entrés aujourd'hui, on les met où ? ». */
export function EnteredToday({ rows }: { rows: EnteredRow[] }) {
  const [all, setAll] = useState(false);
  return (
    <section className="ch-block wh" aria-labelledby="d-entered">
      <div className="ch-title">
        <h2 id="d-entered">شكون دخل اليوم؟</h2>
        <p className="ch-date">{rows.length > 0 ? `${studentsInDarija(rows.length)}. ختار ليهم الشهر، وكيتسجل بوحدو.` : "مازال ما دخل حتى واحد اليوم."}</p>
      </div>
      {rows.length > 0 ? (
        <ul className="wh-list">{(all ? rows : rows.slice(0, FIRST)).map((row) => <Entered key={row.id} row={row} />)}</ul>
      ) : <Link href="/eleves/nouveau" className="wh-new"><UserPlus size={22} aria-hidden="true" /> دخّل تلميذ جديد</Link>}
      {!all && rows.length > FIRST ? <button type="button" className="wh-more" onClick={() => setAll(true)}>شوف الباقي ({rows.length - FIRST})</button> : null}
    </section>
  );
}
