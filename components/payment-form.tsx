"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { recordPayment } from "@/lib/actions";
import { formatMonth } from "@/lib/dates";
import { todayInCasablanca } from "@/lib/dates";
import { formatDh, statusLabel } from "@/lib/format";
import { StateForm, Submit } from "@/components/ui";

type Installment = {
  id: string;
  studentId: string;
  studentName: string;
  periodMonth: string;
  dueDate: string;
  planName: string;
  amountDue: number;
  paid: number;
  remaining: number;
  status: "paid" | "partial" | "pending" | "overdue";
};

export function PaymentForm({
  installments,
  initialStudent,
  initialInstallment,
}: {
  installments: Installment[];
  initialStudent?: string;
  initialInstallment?: string;
}) {
  const [key] = useState(() => crypto.randomUUID());
  const [studentId, setStudentId] = useState(initialStudent ?? "");
  const [installmentId, setInstallmentId] = useState(initialInstallment ?? "");
  const students = useMemo(() => {
    const map = new Map<string, string>();
    installments.forEach((item) => map.set(item.studentId, item.studentName));
    return [...map.entries()];
  }, [installments]);
  const visible = installments.filter((item) => !studentId || item.studentId === studentId);
  const selected = visible.find((item) => item.id === installmentId) ?? visible.find((item) => item.id === initialInstallment) ?? visible[0];
  const anchorRef = useRef<HTMLSpanElement>(null);

  // Venant de « Encaisser » (retards, fiche élève…) : amener le formulaire à l'écran.
  useEffect(() => {
    if (!initialStudent && !initialInstallment) return;
    const section = anchorRef.current?.closest("section") ?? anchorRef.current;
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    const amount = section?.querySelector<HTMLInputElement>('input[name="amount"]');
    setTimeout(() => amount?.focus({ preventScroll: true }), 350);
  }, [initialStudent, initialInstallment]);

  return (
    <StateForm action={recordPayment} className="form-grid">
      <span ref={anchorRef} hidden />
      <input type="hidden" name="idempotency_key" value={key} />
      <label className="field">Élève
        <select value={studentId} onChange={(event) => { setStudentId(event.target.value); setInstallmentId(""); }}>
          <option value="">Tous les élèves avec un reste</option>
          {students.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="field">Échéance
        <select name="installment_id" value={selected?.id ?? ""} onChange={(event) => setInstallmentId(event.target.value)} required>
          {visible.map((item) => (
            <option key={item.id} value={item.id}>
              {item.studentName} · {formatMonth(item.periodMonth)} · {item.planName} · reste {formatDh(item.remaining)}
              {item.status === "overdue" ? " · EN RETARD" : item.status === "paid" ? "" : " · impayé"}
            </option>
          ))}
        </select>
      </label>
      {selected ? (
        <div className="card">
          <p className="muted">Dû {formatDh(selected.amountDue)} · Encaissé {formatDh(selected.paid)} · Reste {formatDh(selected.remaining)}</p>
          <p className="muted">Échéance {selected.dueDate} · {statusLabel(selected.status)}</p>
        </div>
      ) : <p className="muted">Aucune échéance ouverte.</p>}
      <div className="form-grid two">
        <label className="field">Montant encaissé
          <input name="amount" type="number" min={1} max={selected?.remaining ?? 1} required defaultValue={selected?.remaining ?? ""} key={selected?.id} />
        </label>
        <label className="field">Date
          <input name="paid_on" type="date" defaultValue={todayInCasablanca()} max={todayInCasablanca()} required />
        </label>
        <label className="field">Mode
          <select name="method" defaultValue="cash">
            <option value="cash">Espèces</option>
            <option value="transfer">Virement</option>
            <option value="check">Chèque</option>
          </select>
        </label>
        <label className="field">Note<textarea name="notes" /></label>
      </div>
      <Submit variant="btn-rose">Encaisser</Submit>
    </StateForm>
  );
}
