"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { FileDown, MessageCircle, Phone, Search, Tag, User } from "lucide-react";
import { fixReductionAction, saveStudentNoteAction } from "@/lib/actions";
import { formatDh, levelLabel } from "@/lib/format";
import type { ActionState } from "@/lib/result";
import { phoneToTelHref } from "@/lib/domain/teachers";
import { whatsappLink } from "@/lib/whatsapp";

export type PayCard = {
  id: string;
  code: string;
  name: string;
  levelCode: string;
  photo: string | null;
  /** Matières du mois, comme on les dit : « الماط + SVT ». */
  subjects: string;
  pack: boolean;
  amount: number;
  reduction: number;
  /** Réduction pas encore écrite sur sa fiche : elle ne compterait pas le mois prochain. */
  unsaved: boolean;
  payments: { id: string; receipt: string; day: string }[];
  daysLate: number;
  /** Mois en retard, seulement quand ce n'est pas le mois en cours. */
  months: string;
  phone: string | null;
  studentPhone: string | null;
  notes: string | null;
  twin: { id: string; code: string } | null;
};

export type PayMode = "paid" | "late" | "gone" | "double";
const PAGE = 30;
const plain = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const days = (count: number) => (count === 1 ? "نهار" : count === 2 ? "يوماين" : count <= 10 ? `${count} أيام` : `${count} يوم`);

function Reduction({ card, month, staff }: { card: PayCard; month: string; staff: boolean }) {
  const [state, action, pending] = useActionState(fixReductionAction, {} as ActionState);
  if (card.reduction <= 0) return <span className="pb-tag is-none">بلا ريدكسيون</span>;
  return (
    <>
      <span className="pb-tag is-promo"><Tag size={14} aria-hidden="true" /> ريدكسيون {formatDh(card.reduction)}</span>
      {staff && card.unsaved && !state.ok ? (
        <form action={action}>
          <input type="hidden" name="student_id" value={card.id} />
          <input type="hidden" name="month" value={month} />
          <button type="submit" className="pb-link" disabled={pending}>{pending ? "…" : "خليها حتى الشهر الجاي"}</button>
        </form>
      ) : null}
      {state.ok ? <span className="pb-tag is-ok">تسجلات</span> : null}
      {state.error ? <span className="form-error">{state.error}</span> : null}
    </>
  );
}

function Why({ card }: { card: PayCard }) {
  const [state, action, pending] = useActionState(saveStudentNoteAction, {} as ActionState);
  return (
    <form action={action} className="pb-why">
      <input type="hidden" name="student_id" value={card.id} />
      <label htmlFor={`why-${card.id}`}>شنو قالو ليك؟ علاش ما بقاش كيجي؟</label>
      <div>
        <input id={`why-${card.id}`} name="notes" defaultValue={card.notes ?? ""} maxLength={500} placeholder="كتب هنا الجواب ديالهم" autoComplete="off" />
        <button type="submit" className="btn-ghost" disabled={pending}>{pending ? "…" : "سجّل"}</button>
      </div>
      {state.ok ? <p className="form-ok">{state.ok}</p> : null}
      {state.error ? <p className="form-error">{state.error}</p> : null}
    </form>
  );
}

function Card({ card, mode, month, staff, index }: { card: PayCard; mode: PayMode; month: string; staff: boolean; index: number }) {
  const message = mode === "gone"
    ? `السلام، معاكم السنتر Excellence Elboukhari. ما بقيناش كنشوفو ${card.name}. لاباس؟ بغينا غير نعرفو واش غيكمل معانا. شكرا 🙏`
    : `السلام، معاكم السنتر Excellence Elboukhari. كنفكروكم بالخلاص ديال ${card.name}: ${formatDh(card.amount)}. شكرا 🙏`;
  const chat = whatsappLink(card.phone, message);
  const name = <strong>{card.name}</strong>;
  return (
    <li className={`pb-card is-${mode}`} style={{ ["--i" as string]: Math.min(index, 12) }}>
      <div className="pb-who">
        <span className="pb-face" aria-hidden="true">
          <User size={24} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {card.photo ? <img src={card.photo} alt="" loading="lazy" decoding="async" ref={(image) => { if (image?.complete && image.naturalWidth === 0) image.hidden = true; }} onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
        </span>
        <div>
          {staff ? <Link href={`/eleves/${card.id}`}>{name}</Link> : name}
          <small>{levelLabel(card.levelCode)} · <bdi dir="ltr">{card.code}</bdi></small>
        </div>
      </div>

      <p className="pb-sum">
        {mode === "double" ? null : <><span>{mode === "paid" ? "خلّص" : "خاصو يخلّص"}</span> <b>{formatDh(card.amount)}</b></>}
        <span className="pb-for">{card.pack ? <em>باك</em> : null}{card.subjects || "—"}{card.months ? ` · ${card.months}` : ""}</span>
      </p>

      <div className="pb-tags">
        {mode === "paid" || card.reduction > 0 ? <Reduction card={card} month={month} staff={staff && mode === "paid"} /> : null}
        {mode === "late" || mode === "gone" ? <span className={`pb-tag is-${mode}`}>فات ليه {days(card.daysLate)}</span> : null}
        {mode === "late" ? <span className="pb-days" role="img" aria-label={`${card.daysLate} من 5 أيام`}>{[1, 2, 3, 4, 5].map((day) => <i key={day} className={day <= card.daysLate ? "is-on" : undefined} style={{ ["--i" as string]: day }} />)}</span> : null}
        {mode === "paid" ? card.payments.map((payment) => (
          <a key={payment.id} className="pb-receipt" href={`/api/reports/recu?id=${payment.id}`} title={payment.receipt}>
            <FileDown size={14} aria-hidden="true" /> الوصل · {payment.day}
          </a>
        )) : null}
      </div>

      {mode === "double" ? (
        <div className="pb-actions">
          <p>هاد التلميذ مسجل جوج مرات. الفيش <bdi dir="ltr">{card.twin?.code}</bdi> راه مخلّصة، وهادي زايدة.</p>
          {staff && card.twin ? <Link className="btn-ghost" href={`/eleves/${card.twin.id}`}>شوف اللي مخلّصة</Link> : null}
        </div>
      ) : null}

      {staff && (mode === "late" || mode === "gone") ? (
        <div className="pb-actions">
          {card.phone ? <a className="pb-call" href={phoneToTelHref(card.phone) ?? undefined}><Phone size={16} aria-hidden="true" /> {mode === "gone" ? "صوني ليهم" : "عيّط"} <bdi dir="ltr">{card.phone}</bdi></a> : <span className="muted">ما عندنا حتى نمرة</span>}
          {card.studentPhone && card.studentPhone !== card.phone ? <a className="btn-ghost" href={phoneToTelHref(card.studentPhone) ?? undefined}>عيّط للتلميذ</a> : null}
          {chat ? <a className="btn-ghost" href={chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> واتساب</a> : null}
          <Link className="btn-ghost" href={`/paiements?nouveau=1&eleve=${card.id}`}>خلّص</Link>
        </div>
      ) : null}
      {staff && mode === "gone" ? <Why card={card} /> : null}
    </li>
  );
}

export function PayCards({ cards, mode, month, staff }: { cards: PayCard[]; mode: PayMode; month: string; staff: boolean }) {
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const levels = useMemo(() => [...new Set(cards.map((card) => card.levelCode))].filter(Boolean).sort((a, b) => a.localeCompare(b)), [cards]);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = cards.filter((card) => {
    if (level && card.levelCode !== level) return false;
    const text = plain([card.name, card.code, card.phone, card.studentPhone, ...card.payments.map((payment) => payment.receipt)].join(" "));
    return words.every((word) => text.includes(word));
  });
  const filters = mode === "paid" || cards.length > 8;
  return (
    <>
      {filters ? (
        <div className="pb-filters">
          <label className="pb-search">
            <Search size={18} aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }} placeholder="قلّب على تلميذ…" aria-label="قلّب على تلميذ" />
          </label>
          {levels.length > 1 ? (
            <div className="pb-levels" role="group" aria-label="المستوى">
              {["", ...levels].map((code) => (
                <button key={code} type="button" aria-pressed={level === code} onClick={() => { setLevel(code); setLimit(PAGE); }}>
                  {code ? code : "كاملين"} <small>{code ? cards.filter((card) => card.levelCode === code).length : cards.length}</small>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {found.length === 0 ? <p className="muted">ما لقينا حتى تلميذ.</p> : (
        <ul className={`pb-list is-${mode}`}>
          {found.slice(0, limit).map((card, index) => <Card key={card.id} card={card} mode={mode} month={month} staff={staff} index={index} />)}
        </ul>
      )}
      {found.length > limit ? (
        <button type="button" className="btn-ghost pb-more" onClick={() => setLimit(limit + 60)}>شوف كثر ({found.length - limit})</button>
      ) : null}
    </>
  );
}
