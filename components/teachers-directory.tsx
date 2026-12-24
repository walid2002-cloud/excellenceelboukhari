"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { removeOrArchiveTeacher, saveTeacher } from "@/lib/actions";
import {
  matchesTeacherQuery,
  phoneToTelHref,
  splitTeacherName,
  validateMoroccanPhone,
  validateTeacherName,
} from "@/lib/domain/teachers";
import { levelLabel } from "@/lib/format";
import type { GroupItem, Level } from "@/lib/data";
import { LevelBadge } from "@/components/ui";

export type TeacherRecord = {
  id: string;
  full_name: string;
  phone: string | null;
  active: boolean;
  payoutCount: number;
  totalGroupCount: number;
};

export function TeachersDirectory({
  levels,
  initialGroups,
  initialTeachers,
  isAdmin,
  openNewInitially,
}: {
  levels: Level[];
  initialGroups: GroupItem[];
  initialTeachers: TeacherRecord[];
  isAdmin: boolean;
  openNewInitially?: boolean;
}) {
  const [teachers, setTeachers] = useState<TeacherRecord[]>(initialTeachers);
  const [groups, setGroups] = useState<GroupItem[]>(initialGroups);
  const [query, setQuery] = useState("");
  const [feedback, setFeedback] = useState<{ ok?: string; error?: string }>({});

  // Sync if server props change
  useEffect(() => {
    setTeachers(initialTeachers);
    setGroups(initialGroups);
  }, [initialTeachers, initialGroups]);

  // Menu (...) open state per teacher
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Close (...) menu on outside click
  useEffect(() => {
    if (!openMenuId) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-teacher-menu]")) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [openMenuId]);

  // Edit / Create modal state
  const [editModal, setEditModal] = useState<{
    open: boolean;
    teacher: TeacherRecord | null;
    focusPhone: boolean;
  }>({ open: Boolean(openNewInitially), teacher: null, focusPhone: false });

  const [lastName, setLastName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  function openCreateModal() {
    setEditModal({ open: true, teacher: null, focusPhone: false });
    setLastName("");
    setFirstName("");
    setPhone("");
    setEditError(null);
  }

  function openEditModal(teacher: TeacherRecord, focusPhone = false) {
    const parts = splitTeacherName(teacher.full_name);
    setEditModal({ open: true, teacher, focusPhone });
    setLastName(parts.lastName);
    setFirstName(parts.firstName);
    setPhone(teacher.phone ?? "");
    setEditError(null);
    setOpenMenuId(null);
  }

  useEffect(() => {
    if (editModal.open && editModal.focusPhone) {
      requestAnimationFrame(() => phoneInputRef.current?.focus());
    }
  }, [editModal]);

  async function handleSaveTeacher(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const nameCheck = validateTeacherName(lastName, firstName);
    if (!nameCheck.ok) {
      setEditError(nameCheck.error ?? "السمية غالطة.");
      return;
    }
    const phoneCheck = validateMoroccanPhone(phone);
    if (!phoneCheck.ok) {
      setEditError(phoneCheck.error ?? "النمرة غالطة.");
      return;
    }

    setSaving(true);
    setEditError(null);
    try {
      const fd = new FormData();
      if (editModal.teacher) fd.set("id", editModal.teacher.id);
      fd.set("last_name", lastName.trim());
      fd.set("first_name", firstName.trim());
      fd.set("phone", phone.trim());
      fd.set("active", "on");

      const res = await saveTeacher({}, fd);
      if (res.error) {
        setEditError(res.error);
        return;
      }
      if (res.teacher) {
        const saved = res.teacher;
        setTeachers((prev) => {
          const exists = prev.some((t) => t.id === saved.id);
          const next = exists
            ? prev.map((t) =>
                t.id === saved.id
                  ? { ...t, full_name: saved.full_name, phone: saved.phone, active: saved.active }
                  : t,
              )
            : [
                ...prev,
                {
                  id: saved.id,
                  full_name: saved.full_name,
                  phone: saved.phone,
                  active: saved.active,
                  payoutCount: 0,
                  totalGroupCount: 0,
                },
              ];
          return next.sort((a, b) => a.full_name.localeCompare(b.full_name, "fr"));
        });
        setGroups((prev) =>
          prev.map((g) =>
            g.teacher?.id === saved.id
              ? { ...g, teacher: { id: saved.id, full_name: saved.full_name } }
              : g,
          ),
        );
      }
      setFeedback({ ok: res.ok ?? "الأستاذ تسجل." });
      setEditModal({ open: false, teacher: null, focusPhone: false });
    } finally {
      setSaving(false);
    }
  }

  // Delete / Archive modal state
  const [deleteTarget, setDeleteTarget] = useState<TeacherRecord | null>(null);
  const [replacementId, setReplacementId] = useState<string>("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function openDeleteModal(teacher: TeacherRecord) {
    setDeleteTarget(teacher);
    setReplacementId("");
    setDeleteError(null);
    setOpenMenuId(null);
  }

  const activeGroups = useMemo(
    () => groups.filter((group) => group.active && group.teacher),
    [groups],
  );

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.active),
    [teachers],
  );

  const assignmentsByTeacher = useMemo(() => {
    const map = new Map<
      string,
      {
        groups: GroupItem[];
        subjects: string[];
        levels: string[];
      }
    >();
    for (const g of activeGroups) {
      const tid = g.teacher?.id;
      if (!tid) continue;
      const entry = map.get(tid) ?? { groups: [], subjects: [], levels: [] };
      entry.groups.push(g);
      if (!entry.subjects.includes(g.subject.name)) entry.subjects.push(g.subject.name);
      const lvl = levelLabel(g.level.code);
      if (!entry.levels.includes(lvl)) entry.levels.push(lvl);
      map.set(tid, entry);
    }
    return map;
  }, [activeGroups]);

  const filteredTeachers = useMemo(
    () => activeTeachers.filter((t) => matchesTeacherQuery(t, query)),
    [activeTeachers, query],
  );

  const deleteAssignments = deleteTarget
    ? (assignmentsByTeacher.get(deleteTarget.id)?.groups ?? [])
    : [];
  const deleteHasLinkedData = deleteTarget
    ? deleteAssignments.length > 0 ||
      deleteTarget.payoutCount > 0 ||
      deleteTarget.totalGroupCount > 0
    : false;

  async function handleConfirmRemove(mode: "archive" | "delete") {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const fd = new FormData();
      fd.set("teacher_id", deleteTarget.id);
      fd.set("mode", mode);
      if (mode === "archive" && replacementId) {
        fd.set("replacement_teacher_id", replacementId);
      }
      const res = await removeOrArchiveTeacher({}, fd);
      if (res.error) {
        setDeleteError(res.error);
        return;
      }

      if (res.deletedId) {
        setTeachers((prev) => prev.filter((t) => t.id !== res.deletedId));
      } else if (res.archivedId) {
        const archivedId = res.archivedId;
        const reassigned = new Set(res.reassignedGroupIds ?? []);
        const rep = res.replacementTeacher ?? null;
        setTeachers((prev) =>
          prev.map((t) => (t.id === archivedId ? { ...t, active: false } : t)),
        );
        if (reassigned.size > 0) {
          setGroups((prev) =>
            prev.map((g) =>
              reassigned.has(g.id)
                ? { ...g, teacher: rep ? { id: rep.id, full_name: rep.full_name } : null }
                : g,
            ),
          );
        }
      }

      setFeedback({ ok: res.ok });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الأساتذة</h1>
          <p className="lead">حل المستوى باش تشوف المواد والأساتذة ديالو.</p>
        </div>
        {isAdmin ? (
          <button type="button" className="btn-blue" onClick={openCreateModal}>
            زيد أستاذ
          </button>
        ) : null}
      </div>

      {feedback.ok ? (
        <p className="form-ok" style={{ marginBottom: 12 }}>
          {feedback.ok}
        </p>
      ) : null}

      <div className="level-chips">
        {levels.map((level) => {
          const levelGroups = activeGroups.filter((group) => group.level.id === level.id);
          const teacherCount = new Set(levelGroups.map((group) => group.teacher!.id)).size;
          return (
            <Link key={level.id} href={`/enseignants/niveaux/${level.id}`} className="level-chip">
              <LevelBadge code={level.code} color={level.color} />
              <span className="level-chip-text">
                <strong>{levelLabel(level.code)}</strong>
                <span className="muted">
                  {teacherCount} أستاذ · {levelGroups.length} مادة
                </span>
              </span>
            </Link>
          );
        })}
      </div>

      {/* Coordonnées des professeurs */}
      <section className="teacher-directory-section">
        <div className="teacher-directory-head">
          <div>
            <h2>نمر الأساتذة</h2>
            <p className="muted">
              {activeTeachers.length} أستاذ خدام
            </p>
          </div>
        </div>

        <div className="search-bar-row" style={{ marginBottom: 12 }}>
          <label className="search-box">
            <span className="sr-only">قلّب بالسمية ولا النمرة</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="قلّب بالسمية ولا النمرة…"
              autoComplete="off"
            />
            {query ? (
              <button
                type="button"
                className="search-clear"
                onClick={() => setQuery("")}
                aria-label="مسح"
              >
                ×
              </button>
            ) : null}
          </label>
          <span className="muted search-count">
            {filteredTeachers.length} / {activeTeachers.length}
          </span>
        </div>

        {filteredTeachers.length === 0 ? (
          <p className="muted">
            {query
              ? `ما لقينا حتى أستاذ بـ «${query}».`
              : "ما كاين حتى أستاذ."}
          </p>
        ) : (
          <div className="teacher-rows">
            {filteredTeachers.map((teacher) => {
              const info = assignmentsByTeacher.get(teacher.id);
              const telHref = phoneToTelHref(teacher.phone);
              const isMenuOpen = openMenuId === teacher.id;

              return (
                <div key={teacher.id} className="teacher-row-card" data-teacher-id={teacher.id}>
                  <span
                    className="teacher-avatar"
                    style={{ background: info?.groups[0]?.level.color ?? "#524efd" }}
                    aria-hidden="true"
                  >
                    {teacher.full_name
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((part) => part.charAt(0).toUpperCase())
                      .join("")}
                  </span>
                  <div className="teacher-row-main">
                    <div className="teacher-row-title">
                      <strong>{teacher.full_name}</strong>
                      {teacher.phone ? (
                        telHref ? (
                          <a href={telHref} className="teacher-phone-link">
                            <bdi dir="ltr">{teacher.phone}</bdi>
                          </a>
                        ) : (
                          <span className="teacher-phone-link"><bdi dir="ltr">{teacher.phone}</bdi></span>
                        )
                      ) : isAdmin ? (
                        <button type="button" className="teacher-add-phone" onClick={() => openEditModal(teacher, true)}>
                          + نمرة
                        </button>
                      ) : (
                        <span className="muted" style={{ fontSize: 12 }}>بلا نمرة</span>
                      )}
                    </div>
                    <div className="teacher-chips">
                      {info && info.groups.length > 0 ? (
                        info.groups.map((group) => (
                          <span
                            key={group.id}
                            className="teacher-chip"
                            style={{
                              ["--chip" as string]: group.level.color,
                              ["--chip-ink" as string]: group.level.code === "3AC" || group.level.code === "TCS" ? "#1b1764" : "#fff",
                            }}
                          >
                            {group.subject.name}
                            <em>{group.level.code}</em>
                          </span>
                        ))
                      ) : (
                        <span className="muted" style={{ fontSize: 12 }}>ما عندو حتى كروب</span>
                      )}
                    </div>
                  </div>

                  {isAdmin ? (
                    <div className="teacher-row-actions">
                      <div className="teacher-menu-wrap" data-teacher-menu>
                        <button
                          type="button"
                          className="btn-quiet teacher-menu-trigger"
                          aria-label={`${teacher.full_name}`}
                          aria-expanded={isMenuOpen}
                          onClick={() => setOpenMenuId(isMenuOpen ? null : teacher.id)}
                        >
                          ⋯
                        </button>
                        {isMenuOpen ? (
                          <div className="teacher-menu-popover" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              className="teacher-menu-item"
                              onClick={() => openEditModal(teacher, false)}
                            >
                              بدّل
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="teacher-menu-item is-danger"
                              onClick={() => openDeleteModal(teacher)}
                            >
                              مسح الأستاذ
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit / Create Teacher Modal */}
      {editModal.open ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-edit-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) {
              setEditModal({ open: false, teacher: null, focusPhone: false });
            }
          }}
        >
          <div className="modal-sheet">
            <div className="modal-head">
              <h2 id="teacher-edit-modal-title">
                {editModal.teacher
                  ? `بدّل · ${editModal.teacher.full_name}`
                  : "زيد أستاذ"}
              </h2>
              <button
                type="button"
                className="modal-close"
                aria-label="سد"
                disabled={saving}
                onClick={() => setEditModal({ open: false, teacher: null, focusPhone: false })}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSaveTeacher} className="stack">
              <div className="form-grid two">
                <label className="field">
                  السمية العائلية
                  <input
                    name="last_name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="مثلا Benali ولا بنعلي"
                    required
                    disabled={saving}
                  />
                </label>
                <label className="field">
                  السمية
                  <input
                    name="first_name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="ماشي ضروري"
                    disabled={saving}
                  />
                </label>
              </div>

              <label className="field">
                النمرة (ماشي ضروري)
                <input
                  ref={phoneInputRef}
                  type="tel"
                  name="phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="06 00 00 00 00 ولا +212 6 00 00 00 00"
                  disabled={saving}
                />
              </label>

              {editError ? <p className="form-err">{editError}</p> : null}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={saving}
                  onClick={() => setEditModal({ open: false, teacher: null, focusPhone: false })}
                >
                  لغي
                </button>
                <button type="submit" className="btn-blue" disabled={saving}>
                  {saving ? "كنسجلو…" : "سجّل"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Delete / Archive Confirmation Modal */}
      {deleteTarget ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-delete-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setDeleteTarget(null);
          }}
        >
          <div className="modal-sheet">
            <div className="modal-head">
              <h2 id="teacher-delete-modal-title">
                {deleteHasLinkedData
                  ? `وقّف ${deleteTarget.full_name}`
                  : `مسح ${deleteTarget.full_name}`}
              </h2>
              <button
                type="button"
                className="modal-close"
                aria-label="سد"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                ×
              </button>
            </div>

            <div className="stack">
              {deleteAssignments.length > 0 ? (
                <>
                  <p style={{ margin: 0 }}>
                    <strong>{deleteTarget.full_name}</strong> مازال عندو{" "}
                    <strong>{deleteAssignments.length}</strong> كروب
                     خدام
                     :
                  </p>
                  <ul className="teacher-impact-list">
                    {deleteAssignments.map((g) => (
                      <li key={g.id}>
                        <strong>{levelLabel(g.level.code)}</strong> · {g.subject.name}
                      </li>
                    ))}
                  </ul>
                  <label className="field">
                    ختار أستاذ فبلاصتو (ماشي ضروري)
                    <select
                      value={replacementId}
                      onChange={(e) => setReplacementId(e.target.value)}
                      disabled={deleting}
                    >
                      <option value="">خليه بلا أستاذ دابا</option>
                      {activeTeachers
                        .filter((t) => t.id !== deleteTarget.id)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.full_name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                    المعلومات ديال <strong>{deleteTarget.full_name}</strong> غتوقف، وكلشي اللي فات كيبقى محفوظ.
                  </p>
                </>
              ) : deleteHasLinkedData ? (
                <p style={{ margin: 0 }}>
                  <strong>{deleteTarget.full_name}</strong> عندو خلصات مسجلة ({deleteTarget.payoutCount} خلصة). غيتخبى، وكلشي اللي فات كيبقى محفوظ.
                </p>
              ) : (
                <p style={{ margin: 0 }}>
                  بغيتي تمسح نهائيا{" "}
                  <strong>{deleteTarget.full_name}</strong> ؟ ما عندو لا كروب لا خلصة.
                </p>
              )}

              {deleteError ? <p className="form-err">{deleteError}</p> : null}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  لغي
                </button>
                {deleteHasLinkedData ? (
                  <button
                    type="button"
                    className="btn-rose"
                    disabled={deleting}
                    onClick={() => handleConfirmRemove("archive")}
                  >
                    {deleting ? "كنوقفوه…" : "وقّف"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-rose"
                    disabled={deleting}
                    onClick={() => handleConfirmRemove("delete")}
                  >
                    {deleting ? "كنمسحو…" : "مسح نهائيا"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
