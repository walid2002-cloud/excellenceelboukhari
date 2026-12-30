"use client";

import { useEffect, useRef, useState } from "react";
import { recordPayment } from "@/lib/actions";
import type { StudentBills } from "@/lib/data";
import { formatDh } from "@/lib/format";
import { firstOpen, PayFields } from "@/components/pay-panel";
import { StateForm, Submit } from "@/components/ui";

/** Encaisser : l'élève, puis tout ce que l'administrateur choisit. */
export function PaymentForm({ students, choices, month, dueDay, initialStudent }: { students: StudentBills[]; choices: string[]; month: string; dueDay: number; initialStudent?: string }) {
  const [studentId, setStudentId] = useState(students.some((row) => row.id === initialStudent) ? initialStudent! : "");
  const [picked, setPicked] = useState<{ id: string; month: string } | null>(null);
  const student = students.find((row) => row.id === studentId);
  const chosen = student ? (picked?.id === student.id ? picked.month : firstOpen(student.bills, choices, month)) : month;
  const anchorRef = useRef<HTMLSpanElement>(null);

  // Venant d'une liste ou d'une fiche : amener le formulaire à l'écran.
  useEffect(() => {
    if (!initialStudent) return;
    const section = anchorRef.current?.closest("section") ?? anchorRef.current;
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [initialStudent]);

  return (
    <StateForm action={recordPayment} className="form-grid">
      <span ref={anchorRef} hidden />
      <label className="field">التلميذ
        <select name="student_id" value={studentId} onChange={(event) => setStudentId(event.target.value)} required>
          <option value="">ختار التلميذ</option>
          {students.map((row) => <option key={row.id} value={row.id}>{row.name}{row.levelCode ? ` · ${row.levelCode}` : ""}</option>)}
        </select>
      </label>
      {student ? (
        <>
          <p className="pb-price"><span>{student.label}</span><strong>{formatDh(student.monthly)} فالشهر</strong></p>
          <PayFields key={student.id} monthly={student.monthly} bills={student.bills} choices={choices} dueDay={dueDay} month={chosen} onMonth={(next) => setPicked({ id: student.id, month: next })} />
          <Submit variant="btn-rose">خلّص</Submit>
        </>
      ) : null}
    </StateForm>
  );
}
