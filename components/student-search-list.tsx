"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatDh, matchesStudentCode, studentCode } from "@/lib/format";
import type { Messages } from "@/lib/i18n/messages";
import { StudentActionsMenu } from "@/components/student-actions-menu";

/** Fourni seulement pour l'administrateur : bouton supprimer / archiver sur chaque ligne. */
export type AdminRowActions = {
  labels: Messages["studentFile"];
  today: string;
  paidIds: string[];
};

export type StudentRow = {
  id: string;
  firstName: string;
  lastName: string;
  parentPhone: string | null;
  hasPhoto: boolean;
  photoPath: string | null;
  formula: string;
  monthly: number;
  paid: number;
  paymentStatus: "paid" | "partial" | "pending" | "overdue" | "none";
};

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function initials(firstName: string, lastName: string) {
  return `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase() || "EL";
}

function storageKey(levelId: string) {
  return `ee_group_list_state:${levelId}`;
}

export function StudentSearchList({
  levelId,
  levelCode,
  students,
  canEdit,
  canSeeMoney,
  admin,
}: {
  levelId: string;
  levelCode?: string;
  students: StudentRow[];
  canEdit: boolean;
  canSeeMoney: boolean;
  admin?: AdminRowActions;
}) {
  const paidIds = useMemo(() => new Set(admin?.paidIds ?? []), [admin?.paidIds]);
  const [query, setQuery] = useState("");
  const [restored, setRestored] = useState(false);
  const restoredScrollRef = useRef(false);

  // Restore saved search query & scroll position when returning from a student file
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey(levelId));
      if (raw) {
        const saved = JSON.parse(raw) as { q?: string; scrollY?: number };
        if (typeof saved.q === "string" && saved.q.length > 0) {
          setQuery(saved.q);
        }
        if (typeof saved.scrollY === "number" && saved.scrollY > 0 && !restoredScrollRef.current) {
          restoredScrollRef.current = true;
          requestAnimationFrame(() => {
            window.scrollTo({ top: saved.scrollY, behavior: "instant" as ScrollBehavior });
          });
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      setRestored(true);
    }
  }, [levelId]);

  // Persist search query as user types
  useEffect(() => {
    if (!restored) return;
    try {
      const raw = sessionStorage.getItem(storageKey(levelId));
      const prev = raw ? (JSON.parse(raw) as { q?: string; scrollY?: number }) : {};
      sessionStorage.setItem(
        storageKey(levelId),
        JSON.stringify({ ...prev, q: query }),
      );
    } catch {
      // Ignore storage errors
    }
  }, [levelId, query, restored]);

  const savePosition = () => {
    try {
      sessionStorage.setItem(
        storageKey(levelId),
        JSON.stringify({ q: query, scrollY: window.scrollY }),
      );
    } catch {
      // Ignore storage errors
    }
  };

  const filtered = useMemo(() => {
    const q = normalize(query);
    if (!q) return students;
    const qDigits = digitsOnly(q);
    return students.filter((student) => {
      if (matchesStudentCode(student.id, levelCode, query)) return true;
      const code = normalize(studentCode(student.id, levelCode));
      if (code.includes(q)) return true;
      const fullA = normalize(`${student.lastName} ${student.firstName}`);
      const fullB = normalize(`${student.firstName} ${student.lastName}`);
      if (fullA.includes(q) || fullB.includes(q)) return true;
      if (student.parentPhone) {
        if (normalize(student.parentPhone).includes(q)) return true;
        if (qDigits.length >= 2 && digitsOnly(student.parentPhone).includes(qDigits)) return true;
      }
      return false;
    });
  }, [students, query]);

  const statusMeta = (status: StudentRow["paymentStatus"]) => {
    if (status === "paid") return { text: "Payé", cls: "paid" };
    if (status === "overdue") return { text: "En retard", cls: "overdue" };
    if (status === "partial") return { text: "Partiel", cls: "partial" };
    return { text: "Non payé", cls: "pending" };
  };

  return (
    <div className="student-search-wrap">
      <div className="search-bar-row">
        <label className="search-box">
          <span className="sr-only">Rechercher par nom, prénom ou téléphone</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher par nom, prénom ou téléphone…"
            autoComplete="off"
          />
          {query ? (
            <button
              type="button"
              className="search-clear"
              onClick={() => setQuery("")}
              aria-label="Effacer la recherche"
            >
              ×
            </button>
          ) : null}
        </label>
        <span className="muted search-count">
          {filtered.length} / {students.length} élève{students.length > 1 ? "s" : ""}
        </span>
      </div>

      {filtered.length === 0 ? (
        <p className="muted" style={{ padding: "14px 4px" }}>
          {query ? `Aucun élève trouvé pour « ${query} ».` : "Aucun élève dans ce groupe."}
        </p>
      ) : (
        <div className="student-rows">
          {filtered.map((student) => {
            const st = statusMeta(student.paymentStatus);
            const photoSrc = student.hasPhoto
              ? `/api/photos/${student.id}?size=thumb&v=${encodeURIComponent(student.photoPath ?? "1")}`
              : null;
            return (
              <div key={student.id} className="student-row-card">
                <Link
                  href={`/eleves/${student.id}`}
                  className="student-row-main"
                  onClick={savePosition}
                >
                  <span className="avatar avatar-sm" aria-hidden="true">
                    {photoSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photoSrc} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <span>{initials(student.firstName, student.lastName)}</span>
                    )}
                  </span>
                  <div className="student-row-info">
                    <div className="student-row-name">
                      <span className="student-id-pill">{studentCode(student.id, levelCode)}</span>
                      <strong>{student.lastName} {student.firstName}</strong>
                      {student.parentPhone ? (
                        <span className="student-row-phone">{student.parentPhone}</span>
                      ) : null}
                    </div>
                    <p className="muted student-row-sub">
                      {student.formula}
                      {canSeeMoney ? ` · ${formatDh(student.monthly)} / mois` : ""}
                    </p>
                  </div>
                </Link>

                <div className="student-row-actions">
                  {canSeeMoney ? (
                    <span className={`pill pill-${st.cls}`}>{st.text}</span>
                  ) : null}
                  {canEdit ? (
                    <Link
                      href={`/eleves/${student.id}?modifier=1`}
                      className="btn-quiet student-row-edit"
                      onClick={savePosition}
                    >
                      Modifier
                    </Link>
                  ) : null}
                  {admin ? (
                    <StudentActionsMenu
                      studentId={student.id}
                      name={`${student.lastName} ${student.firstName}`}
                      hasPayments={paidIds.has(student.id)}
                      today={admin.today}
                      labels={admin.labels}
                      trigger="trash"
                      stay
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
