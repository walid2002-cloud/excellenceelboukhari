import Link from "next/link";
import { notFound } from "next/navigation";
import {
  assignGroupAction,
  changeFormulaAction,
  leaveGroupAction,
  voidPaymentAction,
} from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getPlans, getStudent, listGroups } from "@/lib/data";
import { formatDay, formatMonth, weekdayLabel, formatTime } from "@/lib/dates";
import { formatDh, methodLabel } from "@/lib/format";
import { StudentForm } from "@/components/student-form";
import { Avatar, LevelBadge, StateForm, StatusBadge, Submit } from "@/components/ui";

export default async function StudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ photo?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const student = await getStudent(supabase, id);
  if (!student) notFound();
  const [plans, groups] = await Promise.all([getPlans(supabase), listGroups(supabase)]);
  const levelGroups = groups.filter((group) => group.level.id === student.level.id && group.active);
  return (
    <>
      {query.photo ? <p className="form-error">L'élève est inscrit, mais la photo n'a pas été enregistrée. Vous pouvez la ajouter ici.</p> : null}
      <div className="person" style={{ marginBottom: 16 }}>
        <Avatar id={student.id} first={student.firstName} last={student.lastName} hasPhoto={student.hasPhoto} size={72} />
        <div style={{ flex: 1 }}>
          <p className="kicker">Fiche élève</p>
          <h1>{student.lastName} {student.firstName}</h1>
          <p className="muted">{student.parentName ?? "Parent non renseigné"} · {student.parentPhone ?? "sans téléphone"}</p>
        </div>
        <LevelBadge code={student.level.code} color={student.level.color} />
      </div>
      <div className="row" style={{ marginBottom: 16 }}>
        <Link className="btn-rose" href={`/paiements?eleve=${student.id}`}>Encaisser</Link>
        <span className="badge">{student.status === "active" ? "Actif" : "Archivé"}</span>
        <span className="muted">Inscrit le {formatDay(student.enrolledOn)}</span>
      </div>
      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Formule en cours</h2>
        {student.formula.length === 0 ? <p className="muted">Aucune formule active.</p> : student.formula.map((plan) => (
          <p key={plan.id}><strong>{plan.name}</strong> · {formatDh(plan.amount)} / mois<br /><span className="muted">{plan.subjects.join(", ")}</span></p>
        ))}
        <StateForm action={changeFormulaAction} className="form-grid">
          <input type="hidden" name="student_id" value={student.id} />
          <input type="hidden" name="mode" value="next_month" />
          <p className="muted">Le nouveau tarif commence le mois prochain. Les échéances déjà créées ne changent pas.</p>
          {plans.filter((plan) => plan.level_id === student.level.id && plan.active).map((plan) => (
            <label key={plan.id} className="choice">
              <input type={plan.kind === "pack" ? "radio" : "checkbox"} name="plan_id" value={plan.id} />
              <span><strong>{plan.name}</strong><span className="muted">{formatDh(plan.price_dh)}</span></span>
            </label>
          ))}
          <Submit variant="btn-ghost">Appliquer le mois prochain</Submit>
        </StateForm>
        {profile.role === "admin" ? (
          <StateForm action={changeFormulaAction} className="form-grid">
            <input type="hidden" name="student_id" value={student.id} />
            <input type="hidden" name="mode" value="correct_unpaid_current" />
            {plans.filter((plan) => plan.level_id === student.level.id && plan.active).map((plan) => (
              <label key={plan.id} className="choice">
                <input type={plan.kind === "pack" ? "radio" : "checkbox"} name="plan_id" value={plan.id} />
                <span>{plan.name}</span>
              </label>
            ))}
            <Submit variant="btn-ghost">Corriger ce mois s'il n'est pas encaissé</Submit>
          </StateForm>
        ) : null}
      </section>
      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Cours</h2>
        {student.courses.length === 0 ? <p className="muted">Pas encore de groupe.</p> : student.courses.map((course) => (
          <div key={course.groupId} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{course.subject}</strong> · {course.name}</p>
              <p className="muted">{weekdayLabel(course.weekday)} · {formatTime(course.start)}–{formatTime(course.end)} · {course.teacher}</p>
            </div>
            <StateForm action={leaveGroupAction}>
              <input type="hidden" name="student_id" value={student.id} />
              <input type="hidden" name="group_id" value={course.groupId} />
              <Submit variant="btn-ghost">Retirer</Submit>
            </StateForm>
          </div>
        ))}
        <StateForm action={assignGroupAction} className="row">
          <input type="hidden" name="student_id" value={student.id} />
          <label className="field" style={{ flex: 1 }}>Groupe
            <select name="group_id" required>
              {levelGroups.map((group) => (
                <option key={group.id} value={group.id}>{group.subject.name} · {group.name} · {group.teacher?.full_name ?? "Sans prof"}</option>
              ))}
            </select>
          </label>
          <Submit>Affecter</Submit>
        </StateForm>
      </section>
      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Échéances</h2>
        <div className="list">
          {student.balances.map((balance) => (
            <div key={balance.id} className="person">
              <div style={{ flex: 1 }}>
                <p><strong>{formatMonth(balance.periodMonth)}</strong> · {balance.planName}</p>
                <p className="muted">Dû {formatDh(balance.amountDue)} · Encaissé {formatDh(balance.paid)} · Reste {formatDh(balance.remaining)} · {formatDay(balance.dueDate)}</p>
              </div>
              <StatusBadge status={balance.status} />
            </div>
          ))}
        </div>
        <h2>Encaissements</h2>
        {student.payments.map((payment) => (
          <div key={payment.id} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{payment.receipt}</strong> · {formatDh(payment.amount)}</p>
              <p className="muted">{formatDay(payment.paidOn)} · {methodLabel(payment.method)} · {payment.planName}{payment.voided ? " · annulé" : ""}</p>
            </div>
            <a className="btn-ghost" href={`/api/reports/recu?id=${payment.id}`}>Reçu</a>
          </div>
        ))}
        {profile.role === "admin" ? student.payments.filter((payment) => !payment.voided).map((payment) => (
          <StateForm key={payment.id} action={voidPaymentAction} className="row">
            <input type="hidden" name="payment_id" value={payment.id} />
            <label className="field" style={{ flex: 1 }}>Annuler {payment.receipt}<input name="reason" placeholder="Motif de la correction" required /></label>
            <Submit variant="btn-ghost">Annuler</Submit>
          </StateForm>
        )) : null}
      </section>
      <section className="card">
        <h2>Mettre à jour</h2>
        <StudentForm levels={[student.level]} plans={plans} groups={groups} student={student} />
      </section>
    </>
  );
}
