import Link from "next/link";
import { saveGroup } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getLevels, getSubjects, listGroups, listTeachers } from "@/lib/data";
import { formatTime, WEEKDAYS, weekdayLabel } from "@/lib/dates";
import { LevelBadge, StateForm, Submit } from "@/components/ui";

export default async function GroupsPage() {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const [groups, levels, subjects, teachers] = await Promise.all([
    listGroups(supabase),
    getLevels(supabase),
    getSubjects(supabase),
    listTeachers(supabase),
  ]);
  return (
    <>
      <p className="kicker">Cours</p>
      <h1>Groupes</h1>
      <div className="list" style={{ marginTop: 16 }}>
        {groups.map((group) => (
          <Link key={group.id} href={`/groupes/${group.id}`} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{group.name}</strong></p>
              <p className="muted">{group.subject.name} · {group.teacher?.full_name ?? "Professeur à désigner"} · {weekdayLabel(group.weekday)} {formatTime(group.start)}–{formatTime(group.end)}</p>
            </div>
            <div style={{ textAlign: "right" }}>
              <LevelBadge code={group.level.code} color={group.level.color} />
              <p className="muted">{group.count} élève{group.count > 1 ? "s" : ""}</p>
            </div>
          </Link>
        ))}
      </div>
      {profile.role === "admin" ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>Nouveau groupe</h2>
          <StateForm action={saveGroup} className="form-grid two">
            <label className="field">Nom<input name="name" required /></label>
            <label className="field">Niveau<select name="level_id">{levels.map((level) => <option key={level.id} value={level.id}>{level.code}</option>)}</select></label>
            <label className="field">Matière<select name="subject_id">{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
            <label className="field">Professeur
              <select name="teacher_id"><option value="">À désigner</option>{teachers.filter((teacher) => teacher.active).map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>)}</select>
            </label>
            <label className="field">Jour<select name="weekday">{WEEKDAYS.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}</select></label>
            <label className="field">Début<input type="time" name="start_time" defaultValue="18:00" required /></label>
            <label className="field">Fin<input type="time" name="end_time" defaultValue="20:00" required /></label>
            <Submit>Créer le groupe</Submit>
          </StateForm>
        </section>
      ) : <p className="muted">La création des groupes est réservée à l'administrateur.</p>}
    </>
  );
}
