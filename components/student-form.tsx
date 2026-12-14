"use client";

import { useMemo, useState } from "react";
import { createStudent, updateStudent } from "@/lib/actions";
import { todayInCasablanca } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import type { ActionState } from "@/lib/result";
import type { GroupItem, Level, Plan, StudentFile } from "@/lib/data";
import { PhotoField } from "@/components/photo-field";
import { StateForm, Submit } from "@/components/ui";

export function StudentForm({
  levels,
  plans,
  groups,
  student,
  defaultLevelId,
  defaultEnrolledOn,
  onlyMonth,
  onlyMonthLabel,
}: {
  levels: Level[];
  plans: Plan[];
  groups: GroupItem[];
  student?: StudentFile;
  defaultLevelId?: string;
  defaultEnrolledOn?: string;
  /** Inscription pour un seul mois passé (ex. venu en novembre puis parti). */
  onlyMonth?: string;
  onlyMonthLabel?: string;
}) {
  const initialLevel =
    student?.level.id
    ?? (defaultLevelId && levels.some((level) => level.id === defaultLevelId) ? defaultLevelId : levels[0]?.id)
    ?? "";
  const [levelId, setLevelId] = useState(initialLevel);
  const [mode, setMode] = useState<"subjects" | "pack">("subjects");
  const [selected, setSelected] = useState<string[]>([]);
  const [groupChoice, setGroupChoice] = useState<Record<string, string>>({});
  const levelPlans = plans.filter((plan) => plan.level_id === levelId && plan.active);
  const subjectPlans = levelPlans.filter((plan) => plan.kind === "subject");
  const packs = levelPlans.filter((plan) => plan.kind === "pack");
  const chosen = levelPlans.filter((plan) => selected.includes(plan.id));
  const subjectIds = new Set(chosen.flatMap((plan) => plan.subjects.map((subject) => subject.id)));
  const levelGroups = groups.filter((group) => group.active && group.level.id === levelId);
  const groupsBySubject = new Map<string, GroupItem[]>();
  levelGroups.forEach((group) => {
    groupsBySubject.set(group.subject.id, [...(groupsBySubject.get(group.subject.id) ?? []), group]);
  });
  // Un groupe par matière choisie, automatiquement (le seul groupe de la matière, ou celui choisi dans la liste).
  const assignedGroupIds = [...subjectIds]
    .map((subjectId) => {
      const options = groupsBySubject.get(subjectId) ?? [];
      if (options.length === 0) return null;
      const picked = groupChoice[subjectId];
      return options.some((group) => group.id === picked) ? picked : options[0].id;
    })
    .filter((id): id is string => Boolean(id));
  const teachersFor = (plan: Plan) =>
    plan.subjects
      .map((subject) => groupsBySubject.get(subject.id)?.[0]?.teacher?.full_name)
      .filter(Boolean)
      .join(", ");
  const action = useMemo(
    () => (student ? updateStudent.bind(null, student.id) : createStudent) as (
      state: ActionState,
      formData: FormData,
    ) => Promise<ActionState>,
    [student],
  );

  function toggle(id: string, pack: boolean) {
    if (pack) {
      setMode("pack");
      setSelected([id]);
      return;
    }
    setMode("subjects");
    setSelected((current) => {
      const withoutPacks = current.filter((item) => packs.every((packPlan) => packPlan.id !== item));
      return withoutPacks.includes(id) ? withoutPacks.filter((item) => item !== id) : [...withoutPacks, id];
    });
  }

  return (
    <StateForm action={action} className="form-grid">
      {student ? <input type="hidden" name="photo_path" value={student.photoPath ?? ""} /> : null}
      <div className="form-grid two">
        <label className="field">Nom<input name="last_name" required defaultValue={student?.lastName} /></label>
        <label className="field">Prénom<input name="first_name" required defaultValue={student?.firstName} /></label>
        <label className="field">Parent<input name="parent_name" defaultValue={student?.parentName ?? ""} /></label>
        <label className="field">Téléphone du parent<input name="parent_phone" inputMode="tel" defaultValue={student?.parentPhone ?? ""} /></label>
        {student ? (
          <label className="field">Statut
            <select name="status" defaultValue={student.status}>
              <option value="active">Actif</option>
              <option value="archived">Archivé</option>
            </select>
          </label>
        ) : (
          <label className="field">Date d'inscription
            <input type="date" name="enrolled_on" defaultValue={defaultEnrolledOn ?? todayInCasablanca()} required />
          </label>
        )}
        {onlyMonth ? (
          <label className="only-month-check">
            <input type="checkbox" name="only_month" value={onlyMonth} defaultChecked />
            <span>Seulement {onlyMonthLabel} : ne pas facturer les mois suivants</span>
          </label>
        ) : null}
        <label className="field">Niveau
          <select name="level_id" value={levelId} disabled={Boolean(student)} onChange={(event) => { setLevelId(event.target.value); setSelected([]); }}>
            {levels.map((level) => <option key={level.id} value={level.id}>{level.code} — {level.name}</option>)}
          </select>
        </label>
      </div>
      <PhotoField
        first={student?.firstName ?? ""}
        last={student?.lastName ?? ""}
        studentId={student?.id}
        hasPhoto={student?.hasPhoto}
      />
      <label className="field">Notes<textarea name="notes" defaultValue={student?.notes ?? ""} /></label>
      {student ? null : levelPlans.length === 0 ? (
        <div className="callout"><strong>Tarifs à renseigner</strong><p>Ce niveau n'a pas encore de formule. L'administrateur les ajoute dans Paramètres.</p></div>
      ) : (
        <>
          <div className="row">
            <button type="button" className={mode === "subjects" ? "btn-blue" : "btn-ghost"} onClick={() => { setMode("subjects"); setSelected([]); }}>Matières au détail</button>
            <button type="button" className={mode === "pack" ? "btn-blue" : "btn-ghost"} onClick={() => { setMode("pack"); setSelected([]); }} disabled={packs.length === 0}>Pack</button>
          </div>
          <div className="list">
            {(mode === "pack" ? packs : subjectPlans).map((plan) => (
              <label key={plan.id} className="choice">
                <input
                  type={mode === "pack" ? "radio" : "checkbox"}
                  name="plan_id"
                  value={plan.id}
                  checked={selected.includes(plan.id)}
                  onChange={() => toggle(plan.id, mode === "pack")}
                />
                <span>
                  <strong>{plan.name}</strong>
                  <span className="muted">
                    {plan.subjects.map((subject) => subject.name).join(", ")} · {formatDh(plan.price_dh)} / mois
                    {teachersFor(plan) ? ` · Prof : ${teachersFor(plan)}` : ""}
                  </span>
                </span>
              </label>
            ))}
          </div>
          {assignedGroupIds.map((id) => <input key={id} type="hidden" name="group_id" value={id} />)}
          {[...subjectIds]
            .filter((subjectId) => (groupsBySubject.get(subjectId)?.length ?? 0) > 1)
            .map((subjectId) => {
              const options = groupsBySubject.get(subjectId) ?? [];
              return (
                <label key={subjectId} className="field">
                  Groupe de {options[0].subject.name}
                  <select
                    value={groupChoice[subjectId] ?? options[0].id}
                    onChange={(event) => setGroupChoice((current) => ({ ...current, [subjectId]: event.target.value }))}
                  >
                    {options.map((group) => (
                      <option key={group.id} value={group.id}>{group.name} · {group.teacher?.full_name ?? "Sans professeur"}</option>
                    ))}
                  </select>
                </label>
              );
            })}
        </>
      )}
      <Submit variant="btn-rose">{student ? "Enregistrer la fiche" : "Inscrire l'élève"}</Submit>
    </StateForm>
  );
}
