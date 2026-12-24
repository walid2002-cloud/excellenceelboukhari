"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toggleAbsence, updateStudentPhone } from "@/lib/actions";
import { studentCode } from "@/lib/format";
import type { ActionState } from "@/lib/result";

export type AbsenceSheetRow = {
  studentId: string;
  name: string;
  photoUrl?: string | null;
  parentPhone: string | null;
  studentPhone: string | null;
  paid: boolean;
  absent: boolean;
  whatsappHref: string | null;
  monthCount: number;
  monthHistory: string[];
};

type Filter = "all" | "nophone" | "unpaid";

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Recherche par début de mot : « aya kh » trouve « Aya Khadija ». */
function matchesSearch(name: string, query: string) {
  if (!query) return true;
  const words = normalizeSearch(name).split(/\s+/);
  return normalizeSearch(query)
    .split(/\s+/)
    .every((part) => words.some((word) => word.startsWith(part)));
}

function shiftIsoDate(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

export function AbsenceDatePicker({
  date,
  groupId,
}: {
  date: string;
  groupId: string;
}) {
  const router = useRouter();
  function go(next: string) {
    if (!next) return;
    const params = new URLSearchParams();
    params.set("date", next);
    if (groupId) params.set("groupe", groupId);
    router.push(`/absences?${params.toString()}`);
  }
  return (
    <div className="absence-date-nav">
      <button type="button" className="btn-quiet" onClick={() => go(shiftIsoDate(date, -1))}>
        › اللي قبل
      </button>
      <input
        type="date"
        className="absence-date-input"
        value={date}
        aria-label="نهار الحصة"
        onChange={(event) => go(event.target.value)}
      />
      <button type="button" className="btn-quiet" onClick={() => go(shiftIsoDate(date, 1))}>
        اللي من بعد ‹
      </button>
    </div>
  );
}

export function AbsenceSheet({
  groupId,
  sessionDate,
  rows,
  monthLabel,
  levelCode,
}: {
  groupId: string;
  sessionDate: string;
  rows: AbsenceSheetRow[];
  monthLabel: string;
  levelCode?: string;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [absentIds, setAbsentIds] = useState<Set<string>>(() => new Set(rows.filter((row) => row.absent).map((row) => row.studentId)));
  const markAbsent = (studentId: string, value: boolean) =>
    setAbsentIds((current) => {
      const next = new Set(current);
      if (value) next.add(studentId);
      else next.delete(studentId);
      return next;
    });

  const noNumber = rows.filter((row) => !row.parentPhone && !row.studentPhone).length;
  const unpaid = rows.filter((row) => !row.paid).length;

  const visible = useMemo(
    () =>
      rows.filter((row) => {
        if (!matchesSearch(row.name, query)) return false;
        if (filter === "nophone") return !row.parentPhone && !row.studentPhone;
        if (filter === "unpaid") return !row.paid;
        return true;
      }),
    [rows, query, filter],
  );

  const absentCount = rows.filter((row) => absentIds.has(row.studentId)).length;
  const monthRows = rows.filter((row) => row.monthCount > 0).sort((a, b) => b.monthCount - a.monthCount);

  return (
    <>
      {rows.some((row) => row.monthCount >= 3) ? (
        <div className="absence-alert-banner">
          ⚠️ {rows.filter((row) => row.monthCount >= 3).length} تلميذ
          {rows.filter((row) => row.monthCount >= 3).length > 1 ? "s ont" : " a"} غاب 3 مرات ولا كثر هاد الشهر.
        </div>
      ) : null}

      <div className="absence-toolbar">
        <input
          type="search"
          className="student-search"
          placeholder="🔍 كتب السمية (مثلا aya kh)"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="قلّب على تلميذ"
        />
        <div className="absence-chips" role="group" aria-label="قلّب">
          <FilterChip active={filter === "all"} onClick={() => setFilter("all")} label={`كلشي (${rows.length})`} />
          <FilterChip active={filter === "nophone"} onClick={() => setFilter("nophone")} label={`بلا نمرة (${noNumber})`} />
          <FilterChip active={filter === "unpaid"} onClick={() => setFilter("unpaid")} label={`ما خلصوش (${unpaid})`} />
        </div>
      </div>

      <div className="absence-summary" aria-label="ملخص الحصة">
        <div className="absence-ring" style={{ ["--present" as string]: `${rows.length ? ((rows.length - absentCount) / rows.length) * 100 : 100}%` }}>
          <span>
            <strong key={absentCount} className="absence-pop">{rows.length - absentCount}</strong>/{rows.length}
          </span>
        </div>
        <div className="absence-summary-text">
          <strong>
            {absentCount === 0 ? "كلشي حاضر" : `${absentCount} غايبين`}
          </strong>
          <span className="muted">كليكي على «حاضر» باش تكتب التلميذ غايب. كيتسجل ديك الساعة.</span>
        </div>
        {noNumber > 0 ? (
          <button
            type="button"
            className={filter === "nophone" ? "absence-nophone-chip is-active" : "absence-nophone-chip"}
            onClick={() => setFilter(filter === "nophone" ? "all" : "nophone")}
          >
            {noNumber} بلا نمرة
          </button>
        ) : null}
      </div>

      {visible.length === 0 ? (
        <p className="muted">ما لقينا حتى تلميذ.</p>
      ) : (
        <>
          <ul className="absence-list">
            {visible.map((row) => (
              <AbsenceLine
                key={row.studentId}
                groupId={groupId}
                sessionDate={sessionDate}
                row={row}
                levelCode={levelCode}
                onChange={(value) => markAbsent(row.studentId, value)}
              />
            ))}
          </ul>
        </>
      )}

      <section className="card absence-month">
        <h2>الغياب ديال الشهر · {monthLabel}</h2>
        {monthRows.length === 0 ? (
          <p className="muted">ما غاب حتى واحد هاد الشهر فهاد الكروب.</p>
        ) : (
          <ul className="absence-month-list">
            {monthRows.map((row) => (
              <li key={row.studentId}>
                <strong>{row.name}</strong>{" "}
                <span className={row.monthCount >= 3 ? "absence-count-alert" : "absence-count"}>
                  {row.monthCount} غياب
                </span>
                <span className="muted absence-history"> · {row.monthHistory.join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function FilterChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" className={active ? "absence-chip is-active" : "absence-chip"} onClick={onClick} aria-pressed={active}>
      {label}
    </button>
  );
}

function AbsenceLine({
  groupId,
  sessionDate,
  row,
  levelCode,
  onChange,
}: {
  groupId: string;
  sessionDate: string;
  row: AbsenceSheetRow;
  levelCode?: string;
  onChange?: (absent: boolean) => void;
}) {
  const router = useRouter();
  const [photoBroken, setPhotoBroken] = useState(false);
  const [absent, setAbsent] = useState(row.absent);
  const [editingPhones, setEditingPhones] = useState(false);
  const hasPhone = Boolean(row.parentPhone || row.studentPhone);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggle() {
    const next = !absent;
    setAbsent(next);
    onChange?.(next);
    setMessage(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("group_id", groupId);
      fd.set("student_id", row.studentId);
      fd.set("session_date", sessionDate);
      fd.set("absent", next ? "1" : "0");
      const result: ActionState = await toggleAbsence({}, fd);
      if (result.error) {
        setAbsent(!next);
        onChange?.(!next);
        setMessage(result.error);
      }
      router.refresh();
    });
  }

  return (
    <li className={absent ? "absence-line is-absent" : "absence-line"}>
      <div className="absence-main">
        <span className="absence-avatar" aria-hidden="true">
          {row.photoUrl && !photoBroken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={row.photoUrl} alt="" loading="lazy" onError={() => setPhotoBroken(true)} />
          ) : initialsOf(row.name)}
        </span>
        <div className="absence-main-text">
          <strong className="absence-name">{row.name}</strong>
          <div className="absence-tags">
            <span className="student-id-pill">{studentCode(row.studentId, levelCode)}</span>
            <span className={row.paid ? "absence-paid" : "absence-unpaid"}>{row.paid ? "خلّص" : "ما خلّصش"}</span>
            {row.monthCount >= 3 ? <span className="absence-alert-badge">⚠ {row.monthCount} غيابات هاد الشهر</span> : null}
          </div>
          {message ? <span className="form-error">{message}</span> : null}
        </div>
      </div>

      <div className="absence-contact">
        {editingPhones ? (
          <div className="absence-phones">
            <PhoneEditor studentId={row.studentId} field="parent" label="الوالدين" initial={row.parentPhone} />
            <PhoneEditor studentId={row.studentId} field="student" label="التلميذ" initial={row.studentPhone} />
            <button type="button" className="btn-quiet absence-phones-close" onClick={() => setEditingPhones(false)}>
              سد
            </button>
          </div>
        ) : hasPhone ? (
          <button type="button" className="absence-phone-summary" onClick={() => setEditingPhones(true)} title="بدّل النمر">
            {row.parentPhone ? <span><em>الوالدين</em> <bdi dir="ltr">{row.parentPhone}</bdi></span> : null}
            {row.studentPhone ? <span><em>التلميذ</em> <bdi dir="ltr">{row.studentPhone}</bdi></span> : null}
          </button>
        ) : (
          <button type="button" className="absence-add-phone" onClick={() => setEditingPhones(true)}>
            + زيد نمرة
          </button>
        )}
      </div>

      <div className="absence-actions">
        <button
          type="button"
          role="switch"
          aria-checked={absent}
          aria-label={`${row.name}: ${absent ? "غايب" : "حاضر"}`}
          className={absent ? "presence-toggle is-absent" : "presence-toggle"}
          onClick={toggle}
          disabled={isPending}
        >
          <span className="presence-knob" aria-hidden="true" />
          <span className="presence-label presence-label-on">حاضر</span>
          <span className="presence-label presence-label-off">غايب</span>
        </button>
        {absent && row.whatsappHref ? (
          <a className="btn-blue absence-wa" href={row.whatsappHref} target="_blank" rel="noopener noreferrer">
            خبّر الوالدين
          </a>
        ) : null}
        {absent && !row.whatsappHref ? <span className="muted absence-nophone">ما كايناش نمرة الوالدين</span> : null}
      </div>
    </li>
  );
}

function PhoneEditor({
  studentId,
  field,
  label,
  initial,
}: {
  studentId: string;
  field: "parent" | "student";
  label: string;
  initial: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial ?? "");
  const [saved, setSaved] = useState(initial ?? "");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const dirty = value.trim() !== saved.trim();

  function save() {
    if (!dirty || isPending) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.set("student_id", studentId);
      fd.set("field", field);
      fd.set("phone", value);
      const result: ActionState = await updateStudentPhone({}, fd);
      if (result.error) {
        setStatus({ ok: false, text: result.error });
      } else {
        setSaved(value);
        setStatus({ ok: true, text: result.ok ?? "تسجل" });
      }
      router.refresh();
    });
  }

  return (
    <div className="absence-phone-field">
      <span className="absence-phone-label">نمرة {label.toLowerCase()}</span>
      <div className="absence-phone-row">
        <input
          type="tel"
          inputMode="tel"
          value={value}
          placeholder="06 00 00 00 00"
          disabled={isPending}
          onChange={(event) => {
            setValue(event.target.value);
            setStatus(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              save();
            }
          }}
          aria-label={`نمرة ${label.toLowerCase()}`}
        />
        {dirty ? (
          <button type="button" className="btn-blue absence-phone-save" onClick={save} disabled={isPending}>
            {isPending ? "…" : "أكّد"}
          </button>
        ) : null}
      </div>
      {status ? <span className={status.ok ? "absence-phone-ok" : "form-error"}>{status.text}</span> : null}
    </div>
  );
}
