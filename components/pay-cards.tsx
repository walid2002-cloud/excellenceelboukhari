"use client";

import Link from "next/link";
import { useActionState, useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Camera, Check, FileDown, MessageCircle, Phone, Search, Tag, User } from "lucide-react";
import { fixReductionAction, payNow, saveStudentNoteAction, undoPayNow } from "@/lib/actions";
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
  lateMonths: string[];
  /** Sa photo est prise : le centre a déjà vérifié son paiement. */
  photoPaid: boolean;
  /** Une fiche déjà payée porte le même numéro. */
  samePhone: string | null;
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

type Done = { studentId: string; name: string; amount: number; ids: string[]; full: boolean; warning?: string };

/** Le menu recompte ses pastilles. */
function dataChanged() {
  try {
    sessionStorage.removeItem("ee:overdue-counts");
  } catch {
    // stockage indisponible
  }
  window.dispatchEvent(new Event("ee:data-changed"));
}

/** Un clic et c'est payé, sans quitter la page. « عطى قل » n'ouvre qu'une case, pour une réduction. */
function PayButton({ card, onDone }: { card: PayCard; onDone: (done: Done) => void }) {
  const [key, setKey] = useState("");
  const [less, setLess] = useState(false);
  const [given, setGiven] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const pay = (amount?: number) => {
    // La même clé si on réessaie le même montant : un double clic ne compte jamais deux fois.
    const id = key || crypto.randomUUID();
    setKey(id);
    setError("");
    start(async () => {
      try {
        const result = await payNow({ studentId: card.id, months: card.lateMonths, amount, key: id });
        if ("error" in result) {
          setError(result.error);
          return;
        }
        onDone({ studentId: card.id, name: card.name, amount: result.amount, ids: result.ids, full: amount === undefined, warning: result.warning });
        dataChanged();
      } catch {
        setError("الكونيكسيون تقطعات. عاود حل الصفحة وشوف واش تسجل.");
      }
    });
  };
  return (
    <div className="pb-pay">
      {less ? (
        <form onSubmit={(event) => { event.preventDefault(); pay(Number(given)); }}>
          <label htmlFor={`given-${card.id}`}>شحال عطى؟</label>
          <input id={`given-${card.id}`} type="number" inputMode="numeric" min={1} max={card.amount - 1} required autoFocus value={given} onChange={(event) => { setGiven(event.target.value); setKey(""); }} />
          <button type="submit" className="pb-paid" disabled={pending}><Check size={20} aria-hidden="true" /> {pending ? "…" : "خلّص"}</button>
          <button type="button" className="pb-link" onClick={() => { setLess(false); setKey(""); }} disabled={pending}>رجع</button>
          {Number(given) > 0 && Number(given) < card.amount ? <p>ريدكسيون {formatDh(card.amount - Number(given))}، غتبقى حتى الشهور الجايين.</p> : null}
        </form>
      ) : (
        <>
          <button type="button" className="pb-paid" onClick={() => pay()} disabled={pending}><Check size={20} aria-hidden="true" /> {pending ? "…" : `خلّص ${formatDh(card.amount)}`}</button>
          {card.lateMonths.length === 1 ? <button type="button" className="pb-link" onClick={() => { setLess(true); setKey(""); }} disabled={pending}>عطى قل؟</button> : null}
        </>
      )}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </div>
  );
}

/** Tous ceux qui ont leur photo : payés d'un coup, après avoir vu la liste. */
function PhotoPay({ cards }: { cards: PayCard[] }) {
  const [open, setOpen] = useState(false);
  const [skip, setSkip] = useState<Set<string>>(() => new Set(cards.filter((card) => card.samePhone).map((card) => card.id)));
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [keys] = useState(() => new Map<string, string>());
  const chosen = cards.filter((card) => !skip.has(card.id));
  const run = async () => {
    const queue = chosen;
    const failed: string[] = [];
    setErrors([]);
    setTotal(queue.length);
    for (const [index, card] of queue.entries()) {
      setProgress(index + 1);
      const key = keys.get(card.id) ?? crypto.randomUUID();
      keys.set(card.id, key);
      try {
        const result = await payNow({ studentId: card.id, months: card.lateMonths, key });
        if ("error" in result) failed.push(`${card.name}: ${result.error}`);
      } catch {
        failed.push(`${card.name}: الكونيكسيون تقطعات.`);
      }
    }
    setErrors(failed);
    setTotal(0);
    setOpen(false);
    dataChanged();
  };
  if (cards.length === 0 && total === 0 && errors.length === 0) return null;
  return (
    <section className="pb-photo">
      <span className="pb-photo-icon" aria-hidden="true"><Camera size={26} /></span>
      <div>
        <h2>{total > 0 ? `كنسجلو ${progress} من ${total}…` : `${cards.length} دايرين التصويرة`}</h2>
        {total > 0 ? <progress max={total} value={progress} /> : cards.length > 0 ? <p>اللي داير تصويرتو راه خلّص. سجلهم كاملين بكليك.</p> : null}
        {errors.map((error) => <p key={error} className="form-error" role="alert">{error}</p>)}
      </div>
      {total === 0 && !open && cards.length > 0 ? <button type="button" className="pb-paid" onClick={() => setOpen(true)}><Check size={20} aria-hidden="true" /> خلّصهم</button> : null}
      {open && total === 0 ? (
        <div className="pb-photo-list">
          <ul>
            {cards.map((card) => (
              <li key={card.id}>
                <label>
                  <input type="checkbox" checked={!skip.has(card.id)} onChange={() => setSkip((old) => { const next = new Set(old); if (!next.delete(card.id)) next.add(card.id); return next; })} />
                  <span>{card.name}{card.samePhone ? <small>نفس النمرة ديال {card.samePhone} اللي خلّص. يمكن مسجل جوج مرات.</small> : null}</span>
                  <b>{formatDh(card.amount)}</b>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" className="pb-paid" disabled={chosen.length === 0} onClick={run}><Check size={20} aria-hidden="true" /> آه، {chosen.length} خلصو · {formatDh(chosen.reduce((sum, card) => sum + card.amount, 0))}</button>
          <button type="button" className="pb-link" onClick={() => setOpen(false)}>رجع</button>
        </div>
      ) : null}
    </section>
  );
}

/** Confirmation en bas de l'écran, avec le reçu et le retour en arrière. */
function PaidToast({ done, admin, onClose }: { done: Done; admin: boolean; onClose: () => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    const timer = setTimeout(onClose, 15000);
    return () => clearTimeout(timer);
  }, [done, onClose]);
  return (
    <div className="pb-toast" role="status">
      <span className="pb-toast-icon" aria-hidden="true"><Check size={26} /></span>
      <p><strong>{done.name}</strong> خلّص {formatDh(done.amount)}{done.warning ? <small>{done.warning}</small> : null}{error ? <small>{error}</small> : null}</p>
      {done.ids[0] ? <a href={`/api/reports/recu?id=${done.ids[0]}`}>الوصل</a> : null}
      {admin && done.full ? (
        <button type="button" disabled={pending} onClick={() => start(async () => {
          const result = await undoPayNow(done.studentId, done.ids);
          if (result.error) return setError(result.error);
          dataChanged();
          onClose();
        })}>{pending ? "…" : "غلطت، رجعو"}</button>
      ) : null}
    </div>
  );
}

function Card({ card, mode, month, staff, index, onDone }: { card: PayCard; mode: PayMode; month: string; staff: boolean; index: number; onDone: (done: Done) => void }) {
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

      {staff && (mode === "late" || mode === "gone") ? <PayButton card={card} onDone={onDone} /> : null}
      {staff && (mode === "late" || mode === "gone") ? (
        <div className="pb-actions">
          {card.phone ? <a className="pb-call" href={phoneToTelHref(card.phone) ?? undefined}><Phone size={16} aria-hidden="true" /> {mode === "gone" ? "صوني ليهم" : "عيّط"} <bdi dir="ltr">{card.phone}</bdi></a> : <span className="muted">ما عندنا حتى نمرة</span>}
          {card.studentPhone && card.studentPhone !== card.phone ? <a className="btn-ghost" href={phoneToTelHref(card.studentPhone) ?? undefined}>عيّط للتلميذ</a> : null}
          {chat ? <a className="btn-ghost" href={chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> واتساب</a> : null}
        </div>
      ) : null}
      {staff && mode === "gone" ? <Why card={card} /> : null}
    </li>
  );
}

export function PayCards({ cards, mode, month, staff, admin = false, empty }: { cards: PayCard[]; mode: PayMode; month: string; staff: boolean; admin?: boolean; empty?: React.ReactNode }) {
  const [done, setDone] = useState<Done | null>(null);
  const close = useCallback(() => setDone(null), []);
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
      {staff && mode !== "paid" && mode !== "double" ? <PhotoPay cards={cards.filter((card) => card.photoPaid)} /> : null}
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
      {found.length === 0 ? (cards.length === 0 && empty) || <p className="muted">ما لقينا حتى تلميذ.</p> : (
        <ul className={`pb-list is-${mode}`}>
          {found.slice(0, limit).map((card, index) => <Card key={card.id} card={card} mode={mode} month={month} staff={staff} index={index} onDone={setDone} />)}
        </ul>
      )}
      {found.length > limit ? (
        <button type="button" className="btn-ghost pb-more" onClick={() => setLimit(limit + 60)}>شوف كثر ({found.length - limit})</button>
      ) : null}
      {done ? <PaidToast done={done} admin={admin} onClose={close} /> : null}
    </>
  );
}
