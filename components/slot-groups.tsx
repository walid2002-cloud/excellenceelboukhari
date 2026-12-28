"use client";

import { Check, Clock, Gift, Phone, User, X } from "lucide-react";
import { useState } from "react";
import type { SlotRoster, SlotStatus, SlotStudent } from "@/lib/domain/slot-roster";
import { phoneToTelHref } from "@/lib/domain/teachers";
import { studentsInDarija } from "@/lib/domain/simple-overview";

const STATUS: Record<SlotStatus, string> = { paid: "خلّص", unpaid: "ما خلّصش", next: "كيبدا الشهر الجاي", free: "Gratuit" };
const FEW = 8;
type Filter = "all" | "paid" | "unpaid";
const isUnpaid = (status: SlotStatus) => status === "unpaid";

/** « 06 12 34 56 78 » : deux chiffres par deux, plus facile à lire. */
const spaced = (phone: string) => (/^0\d{9}$/.test(phone.replace(/\D/g, "")) ? phone.replace(/\D/g, "").replace(/(\d{2})(?=\d)/g, "$1 ") : phone);

function Face({ student }: { student: SlotStudent }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="ch-story">
      {student.hasPhoto && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/chouf/photo/${student.id}`} alt="" loading="lazy" width={64} height={64} onError={() => setBroken(true)} />
      ) : <User aria-hidden="true" />}
    </span>
  );
}

function Student({ student, index }: { student: SlotStudent; index: number }) {
  const phone = student.phone ?? student.parentPhone;
  const href = phone ? phoneToTelHref(phone) : null;
  const number = phone ? <bdi dir="ltr">{spaced(phone)}</bdi> : null;
  return (
    <li className={`ch-pupil is-${student.status}`} style={{ "--i": Math.min(index, 11) } as React.CSSProperties}>
      <Face student={student} />
      <div>
        <strong><bdi>{student.name}</bdi></strong>
        {phone ? (
          <span className="ch-phone">
            <Phone size={16} aria-hidden="true" />
            {href ? <a href={href}>{number}</a> : number}
            {student.phone ? null : <small>الوالدين</small>}
          </span>
        ) : <span className="ch-phone">ما كايناش النمرة</span>}
      </div>
      <span className="ch-state">
        {student.status === "paid" ? <Check strokeWidth={3} aria-hidden="true" /> : student.status === "next" ? <Clock aria-hidden="true" /> : student.status === "free" ? <Gift aria-hidden="true" /> : <X strokeWidth={3} aria-hidden="true" />}
        {STATUS[student.status]}
      </span>
    </li>
  );
}

/** Les groupes d'horaire : on touche un groupe, ses élèves arrivent avec leur photo, leur numéro et leur paiement. */
export function SlotGroups({ rosters, withoutSlot }: { rosters: SlotRoster[]; withoutSlot: number }) {
  const [open, setOpen] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [all, setAll] = useState(false);
  const roster = rosters[open];
  if (!roster) return null;

  const shown = roster.students.filter((student) => filter === "all" || (filter === "paid" ? student.status === "paid" : isUnpaid(student.status)));
  const visible = all ? shown : shown.slice(0, FEW);
  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "كاملين", count: roster.students.length },
    { key: "paid", label: "خلصو", count: roster.paid },
    { key: "unpaid", label: "ما خلصوش", count: roster.unpaid },
  ];

  return (
    <div className="ch-slots">
      <div className="ch-slot-cards">
        {rosters.map(({ slot, students, paid }, index) => (
          <button key={slot.id} type="button" aria-pressed={open === index} onClick={() => { setOpen(index); setFilter("all"); setAll(false); }}>
            <span className="ch-slot-number" aria-hidden="true">
              <svg viewBox="0 0 72 72">
                <circle className="is-track" cx="36" cy="36" r="32" />
                {paid > 0 ? <circle className="is-paid" cx="36" cy="36" r="32" pathLength={100} style={{ "--len": (paid / Math.max(1, students.filter((student) => student.status !== "free").length)) * 100 } as React.CSSProperties} /> : null}
              </svg>
              <b>{slot.number}</b>
            </span>
            <span>
              <strong>الكروب {slot.number}</strong>
              <span>{slot.days}</span>
              <span>مع <bdi dir="ltr">{slot.start}</bdi></span>
              <span>{studentsInDarija(students.length)}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="ch-filters" role="group" aria-label="شكون نوريك">
        {filters.map((item) => (
          <button key={item.key} type="button" data-tone={item.key} aria-pressed={filter === item.key} onClick={() => { setFilter(item.key); setAll(false); }}>
            {item.label} <b>{item.count}</b>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="ch-date">{roster.students.length === 0 ? "مازال ما ختار حتى تلميذ هاد الكروب." : "ما كاين حتى واحد هنا."}</p>
      ) : (
        <ul className="ch-pupils" key={`${open}-${filter}`}>
          {visible.map((student, index) => <Student key={student.id} student={student} index={index < FEW ? index : index - FEW} />)}
        </ul>
      )}
      {shown.length > FEW ? (
        <button type="button" className="ch-more" onClick={() => setAll((now) => !now)}>{all ? "نقّص من الليستة" : `شوف كاملين (${shown.length})`}</button>
      ) : null}
      {withoutSlot > 0 ? <p className="ch-note">{withoutSlot === 1 ? "تلميذ واحد ديال SVT مازال ما ختارش الكروب ديالو." : withoutSlot === 2 ? "جوج تلامذ ديال SVT مازال ما ختاروش الكروب ديالهم." : `${studentsInDarija(withoutSlot)} ديال SVT مازال ما ختاروش الكروب ديالهم.`}</p> : null}
    </div>
  );
}
