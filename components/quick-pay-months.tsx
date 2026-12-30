"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banknote, Check } from "lucide-react";
import { formatDh } from "@/lib/format";
import { PayPanel, type Bills } from "@/components/pay-panel";

/** Sur la fiche de l'élève : les mois pas soldés, et l'encaissement avec tous les choix. */
export function QuickPay({ studentId, monthly, bills, choices, dueDay, wanted }: { studentId: string; monthly: number; bills: Bills; choices: string[]; dueDay: number; wanted: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [done, setDone] = useState<{ amount: number; month: string; id?: string; warning?: string } | null>(null);
  const owed = bills.filter((row) => row.left > 0 && choices.includes(row.month));
  return (
    <div className="qp-box">
      {done ? (
        <p className="form-ok"><Check size={16} aria-hidden="true" /> خلّص {formatDh(done.amount)} على شهر {Number(done.month.slice(5, 7))}. {done.id ? <a href={`/api/reports/recu?id=${done.id}`}>هبّط الوصل</a> : null} {done.warning}</p>
      ) : null}
      {open ? (
        <PayPanel key={open} studentId={studentId} monthly={monthly} bills={bills} choices={choices} wanted={open} dueDay={dueDay} onClose={() => setOpen(null)}
          onDone={(result) => {
            setOpen(null);
            setDone({ amount: result.amount, month: result.month, id: result.ids[0], warning: result.warning });
            try { sessionStorage.removeItem("ee:overdue-counts"); } catch { /* stockage indisponible */ }
            window.dispatchEvent(new Event("ee:data-changed"));
            router.refresh();
          }} />
      ) : (
        <div className="qp-list">
          {owed.map((row) => (
            <button key={row.month} type="button" className="pb-paid" onClick={() => { setDone(null); setOpen(row.month); }}>
              <Banknote size={20} aria-hidden="true" /> شهر {Number(row.month.slice(5, 7))} · {formatDh(row.left)}
            </button>
          ))}
          <button type="button" className="btn-ghost" onClick={() => { setDone(null); setOpen(wanted); }}>{owed.length > 0 ? "خلّص شهر آخر" : "خلّص شهر"}</button>
        </div>
      )}
    </div>
  );
}
