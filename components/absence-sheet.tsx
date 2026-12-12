"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toggleAbsence, updateStudentPhone } from "@/lib/actions";
import { studentCode } from "@/lib/format";
import type { ActionState } from "@/lib/result";

export type AbsenceSheetRow = {
  studentId: string;
  name: string;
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
        ‹ Précédent
      </button>
      <input
        type="date"
        className="absence-date-input"
        value={date}
        aria-label="Date de la séance"
        onChange={(event) => go(event.target.value)}
      />
      <button type="button" className="btn-quiet" onClick={() => go(shiftIsoDate(date, 1))}>
        Suivant ›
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

  const absentCount = rows.filter((row) => row.absent).length;
  const monthRows = rows.filter((row) => row.monthCount > 0).sort((a, b) => b.monthCount - a.monthCount);

  return (
    <>
      {rows.some((row) => row.monthCount >= 3) ? (
        <div className="absence-alert-banner">
          ⚠️ {rows.filter((row) => row.monthCount >= 3).length} élève
          {rows.filter((row) => row.monthCount >= 3).length > 1 ? "s ont" : " a"} 3 absences ou plus ce mois.
        </div>
      ) : null}
      {noNumber > 0 ? (
        <div className="absence-banner">
          ⚠️ {noNumber} élève{noNumber > 1 ? "s n'ont" : " n'a"} aucun numéro : ce sont eux à compléter.
        </div>
      ) : null}

      <div className="absence-toolbar">
        <input
          type="search"
          className="student-search"
          placeholder="🔍 Nom ou prénom (ex. aya kh)"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Chercher un élève"
        />
        <div className="absence-chips" role="group" aria-label="Filtrer">
          <FilterChip active={filter === "all"} onClick={() => setFilter("all")} label={`Tous (${rows.length})`} />
          <FilterChip active={filter === "nophone"} onClick={() => setFilter("nophone")} label={`Aucun numéro (${noNumber})`} />
          <FilterChip active={filter === "unpaid"} onClick={() => setFilter("unpaid")} label={`Pas payé (${unpaid})`} />
        </div>
      </div>

      <div className="absence-stats" aria-label="Résumé de la séance">
        <div className="absence-stat">
          <span className="absence-stat-value">{rows.length}</span>
          <span className="absence-stat-label">Élèves</span>
        </div>
        <div className="absence-stat is-present">
          <span className="absence-stat-value">{rows.length - absentCount}</span>
          <span className="absence-stat-label">Présents</span>
        </div>
        <div className="absence-stat is-absent">
          <span className="absence-stat-value">{absentCount}</span>
          <span className="absence-stat-label">Absents</span>
        </div>
        <div className="absence-stat is-warn">
          <span className="absence-stat-value">{noNumber}</span>
          <span className="absence-stat-label">Sans numéro</span>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="muted">Aucun élève ne correspond.</p>
      ) : (
        <>
          <div className="absence-head" aria-hidden="true">
            <span>Élève</span>
            <span>Téléphones</span>
            <span>Présence</span>
          </div>
          <ul className="absence-list">
            {visible.map((row) => (
              <AbsenceLine key={row.studentId} groupId={groupId} sessionDate={sessionDate} row={row} levelCode={levelCode} />
            ))}
          </ul>
        </>
      )}

      <section className="card absence-month">
        <h2>Absences du mois · {monthLabel}</h2>
        {monthRows.length === 0 ? (
          <p className="muted">Aucune absence enregistrée ce mois dans cette classe.</p>
        ) : (
          <ul className="absence-month-list">
            {monthRows.map((row) => (
              <li key={row.studentId}>
                <strong>{row.name}</strong>{" "}
                <span className={row.monthCount >= 3 ? "absence-count-alert" : "absence-count"}>
                  {row.monthCount} absence{row.monthCount > 1 ? "s" : ""}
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
}: {
  groupId: string;
  sessionDate: string;
  row: AbsenceSheetRow;
  levelCode?: string;
}) {
  const router = useRouter();
  const [absent, setAbsent] = useState(row.absent);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggle() {
    const next = !absent;
    setAbsent(next);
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
        setMessage(result.error);
      }
      router.refresh();
    });
  }

  return (
    <li className={absent ? "absence-line is-absent" : "absence-line"}>
      <div className="absence-main">
        <span className="absence-avatar" aria-hidden="true">{initialsOf(row.name)}</span>
        <div className="absence-main-text">
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span className="student-id-pill">{studentCode(row.studentId, levelCode)}</span>
            <strong className="absence-name">{row.name}</strong>
          </div>
          <span className={row.paid ? "absence-paid" : "absence-unpaid"}>{row.paid ? "Payé" : "Pas payé"}</span>
          {row.monthCount >= 3 ? (
            <span className="absence-alert-badge">⚠ {row.monthCount} absences ce mois</span>
          ) : null}
          {message ? <span className="form-error">{message}</span> : null}
        </div>
      </div>
      <div className="absence-phones">
        <PhoneEditor studentId={row.studentId} field="parent" label="Parent" initial={row.parentPhone} />
        <PhoneEditor studentId={row.studentId} field="student" label="Élève" initial={row.studentPhone} />
      </div>
      <div className="absence-actions">
        <label className={absent ? "absence-check is-on" : "absence-check"}>
          <input
            type="checkbox"
            checked={absent}
            disabled={isPending}
            onChange={toggle}
          />
          <span>Absent</span>
        </label>
        {absent && row.whatsappHref ? (
          <a className="btn-blue absence-wa" href={row.whatsappHref} target="_blank" rel="noopener noreferrer">
            Prévenir le parent
          </a>
        ) : null}
        {absent && !row.whatsappHref ? <span className="muted absence-nophone">Pas de numéro parent</span> : null}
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
        setStatus({ ok: true, text: result.ok ?? "Enregistré" });
      }
      router.refresh();
    });
  }

  return (
    <div className="absence-phone-field">
      <span className="absence-phone-label">Tél. {label.toLowerCase()}</span>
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
          aria-label={`Téléphone ${label.toLowerCase()}`}
        />
        {dirty ? (
          <button type="button" className="btn-blue absence-phone-save" onClick={save} disabled={isPending}>
            {isPending ? "…" : "Confirmer"}
          </button>
        ) : null}
      </div>
      {status ? <span className={status.ok ? "absence-phone-ok" : "form-error"}>{status.text}</span> : null}
    </div>
  );
}
