"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { assignGroup } from "@/lib/actions";
import { resolveSubjectPricing, type PricingPlan } from "@/lib/domain/pricing";
import { SUBJECT_NAMES } from "@/lib/domain/subject-names";
import { formatDh } from "@/lib/format";
import { SubjectChangeModal, type LevelGroupOption } from "@/components/subject-change-modal";
import { FutureChangesCard } from "@/components/future-changes-card";
import type { FutureStudentChange, StudentFile } from "@/lib/data";

export function StudentSubjectsCard({
  student,
  currentMonth,
  levelPlans,
  levelGroups,
  futureChanges,
  canEdit,
  canSeeMoney,
  allowTeacherSwitch = false,
}: {
  student: StudentFile;
  currentMonth: string;
  levelPlans: PricingPlan[];
  levelGroups: LevelGroupOption[];
  futureChanges: FutureStudentChange[];
  canEdit: boolean;
  canSeeMoney: boolean;
  allowTeacherSwitch?: boolean;
}) {
  const router = useRouter();
  const [groupMessage, setGroupMessage] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [groupBusyId, setGroupBusyId] = useState<string | null>(null);
  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: "add" | "remove" | "change";
    subjectId?: string;
  }>({ open: false, mode: "add" });

  const activeSubjects = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const f of student.formula) {
      for (const s of f.subjectDetails) {
        if (!map.has(s.id)) map.set(s.id, s);
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [student.formula]);

  const currentSubjectIds = useMemo(() => activeSubjects.map((s) => s.id), [activeSubjects]);
  const catalogTotal = student.formula.reduce((sum, f) => sum + f.planPrice, 0);
  const currentMonthlyDue = student.formula.reduce((sum, f) => sum + f.amount, 0);
  const currentReductionDh = Math.max(0, catalogTotal - currentMonthlyDue);

  const resolvedPricing = useMemo(
    () =>
      resolveSubjectPricing({
        levelPlans,
        subjectIds: currentSubjectIds,
        reductionDh: currentReductionDh,
      }),
    [levelPlans, currentSubjectIds, currentReductionDh],
  );

  const courseBySubjectId = useMemo(() => {
    const map = new Map<string, StudentFile["courses"][number]>();
    for (const c of student.courses) {
      if (c.subjectId) map.set(c.subjectId, c);
    }
    return map;
  }, [student.courses]);

  const allLevelSubjectIds = useMemo(() => {
    const set = new Set<string>();
    levelPlans.forEach((p) => p.subjects.forEach((s) => set.add(s.id)));
    return set;
  }, [levelPlans]);

  const hasAddableSubjects = [...allLevelSubjectIds].some(
    (id) => !currentSubjectIds.includes(id),
  );

  const handleTeacherChange = async (subjectId: string, newGroupId: string) => {
    if (!newGroupId) return;
    setGroupBusyId(subjectId);
    setGroupMessage(null);
    try {
      const fd = new FormData();
      fd.set("student_id", student.id);
      fd.set("group_id", newGroupId);
      const res = await assignGroup(fd);
      setGroupMessage(res.error ?? res.ok ?? null);
      router.refresh();
    } finally {
      setGroupBusyId(null);
    }
  };

  return (
    <>
      <section className="sf-card sf-subjects-card">
        <div className="sf-card-head">
          <div className="sf-card-head-title">
            <h2>المواد اللي كيقرا</h2>
            {resolvedPricing?.isPack ? (
              <span className="sf-pack-pill">
                {resolvedPricing.packName}
                {canSeeMoney ? ` · ${formatDh(currentMonthlyDue)} فالشهر` : ""}
              </span>
            ) : null}
          </div>
          {canEdit ? (
            <button
              type="button"
              className="sf-btn-secondary sf-btn-compact"
              disabled={!hasAddableSubjects}
              onClick={() => setModalState({ open: true, mode: "add" })}
            >
              <Plus size={15} aria-hidden="true" />
              <span>زيد مادة</span>
            </button>
          ) : null}
        </div>

        {successBanner ? (
          <div className="sf-success-banner" role="status">
            {successBanner}
          </div>
        ) : null}

        {activeSubjects.length === 0 ? (
          <p className="sf-empty-text">
            {student.freeSubject ? `كيقرا ${SUBJECT_NAMES[student.freeSubject] ?? student.freeSubject} فابور (Gratuit).` : "ما كيقرا حتى مادة دابا."}
          </p>
        ) : (
          <div className="sf-subject-list">
            {activeSubjects.map((subject) => {
              const course = courseBySubjectId.get(subject.id);
              const subjectGroups = levelGroups.filter((g) => g.subjectId === subject.id);
              const priceMeta = resolvedPricing?.perSubjectPrice[subject.id];
              const isIncludedInPack = Boolean(priceMeta?.includedInPack);
              const subjectPrice = priceMeta?.price ?? null;

              return (
                <div key={subject.id} className="sf-subject-row">
                  <div className="sf-subject-info">
                    <span className="sf-subject-name">{subject.name}</span>
                    <div className="sf-subject-teacher">
                      {allowTeacherSwitch && subjectGroups.length > 1 ? (
                        <select
                          aria-label={`أستاذ ${subject.name}`}
                          value={course?.groupId ?? ""}
                          disabled={groupBusyId === subject.id}
                          onChange={(e) => handleTeacherChange(subject.id, e.target.value)}
                          className="sf-teacher-select"
                        >
                          {!course ? <option value="">الأستاذ ما تحددش</option> : null}
                          {subjectGroups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.teacherName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>
                          {course?.teacher ??
                            subjectGroups[0]?.teacherName ??
                            "الأستاذ ما تحددش"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="sf-subject-price-col">
                    {canSeeMoney ? (
                      isIncludedInPack ? (
                        <span className="sf-pack-badge">داخلة فالباك</span>
                      ) : subjectPrice != null ? (
                        <span className="sf-subject-price money">
                          {formatDh(subjectPrice)} فالشهر
                        </span>
                      ) : null
                    ) : null}
                    {canEdit && hasAddableSubjects ? (
                      <button type="button" className="sf-btn-swap" onClick={() => setModalState({ open: true, mode: "change", subjectId: subject.id })}>
                        <Pencil size={15} aria-hidden="true" /> بدّل
                      </button>
                    ) : null}
                    {canEdit ? (
                      <button
                        type="button"
                        className="sf-btn-remove"
                        onClick={() =>
                          setModalState({
                            open: true,
                            mode: "remove",
                            subjectId: subject.id,
                          })
                        }
                      >
                        <Trash2 size={15} aria-hidden="true" /> حيد
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {groupMessage ? <p className="sf-inline-msg">{groupMessage}</p> : null}

        <FutureChangesCard
          studentId={student.id}
          changes={futureChanges}
          canEdit={canEdit}
          canSeeMoney={canSeeMoney}
          embedded
        />
      </section>

      <SubjectChangeModal
        open={modalState.open}
        onClose={() => setModalState((s) => ({ ...s, open: false }))}
        onSuccess={(msg) => setSuccessBanner(msg)}
        studentId={student.id}
        mode={modalState.mode}
        initialSubjectId={modalState.subjectId}
        currentMonth={currentMonth}
        currentSubjectIds={currentSubjectIds}
        currentMonthlyDue={currentMonthlyDue}
        currentReductionDh={currentReductionDh}
        levelPlans={levelPlans}
        levelGroups={levelGroups}
        monthTotals={student.monthTotals}
        canSeeMoney={canSeeMoney}
      />
    </>
  );
}
