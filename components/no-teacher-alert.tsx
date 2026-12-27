"use client";

import Link from "next/link";
import { useActionState } from "react";
import { UserRoundX } from "lucide-react";
import { assignGroupAction } from "@/lib/actions";
import type { WithoutTeacher } from "@/lib/data";
import { SUBJECT_NAMES } from "@/lib/domain/subject-names";
import { levelLabel } from "@/lib/format";
import type { ActionState } from "@/lib/result";

/** Élèves qui ont payé mais qui ne sont chez aucun prof : un clic les met dans son PDF et son salaire. */
export function NoTeacherAlert({ students }: { students: WithoutTeacher[] }) {
  const [state, action, pending] = useActionState(assignGroupAction, {} as ActionState);
  if (students.length === 0) return null;
  return (
    <section className="dbl" aria-label="تلامذ بلا أستاذ">
      {students.map((student) => (
        <div key={`${student.studentId}|${student.subjectCode}`} className="dbl-item">
          <UserRoundX size={28} aria-hidden="true" />
          <div>
            <strong><Link href={`/eleves/${student.studentId}`}><bdi>{student.name}</bdi></Link> ما محدد ليه حتى أستاذ</strong>
            <p>{levelLabel(student.levelCode)} · {SUBJECT_NAMES[student.subjectCode] ?? student.subjectName}. خلّص، ولكن ما داخلش فالحساب ديال الأستاذ. مع من كيقرا؟</p>
          </div>
          <div className="dbl-act">
            {student.choices.map((choice) => (
              <form key={choice.groupId} action={action}>
                <input type="hidden" name="student_id" value={student.studentId} />
                <input type="hidden" name="group_id" value={choice.groupId} />
                <button type="submit" className="btn-blue" disabled={pending}><bdi>{choice.label}</bdi></button>
              </form>
            ))}
          </div>
        </div>
      ))}
      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
    </section>
  );
}
