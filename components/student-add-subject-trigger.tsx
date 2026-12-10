"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { SubjectChangeModal, type LevelGroupOption } from "@/components/subject-change-modal";
import type { PricingPlan } from "@/lib/domain/pricing";

export function StudentAddSubjectTrigger({
  studentId,
  currentMonth,
  currentSubjectIds,
  currentMonthlyDue,
  currentReductionDh,
  levelPlans,
  levelGroups,
  monthTotals,
  canSeeMoney,
  variant = "ghost",
}: {
  studentId: string;
  currentMonth: string;
  currentSubjectIds: string[];
  currentMonthlyDue: number;
  currentReductionDh: number;
  levelPlans: PricingPlan[];
  levelGroups: LevelGroupOption[];
  monthTotals: Record<string, { due: number; paid: number; remaining: number; overpayment: number }>;
  canSeeMoney: boolean;
  variant?: "blue" | "ghost";
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={variant === "blue" ? "btn-blue sf-btn-compact" : "sf-btn-secondary sf-btn-compact"}
        onClick={() => setOpen(true)}
      >
        <Plus size={15} aria-hidden="true" />
        <span>Ajouter une matière</span>
      </button>
      <SubjectChangeModal
        open={open}
        onClose={() => setOpen(false)}
        studentId={studentId}
        mode="add"
        currentMonth={currentMonth}
        currentSubjectIds={currentSubjectIds}
        currentMonthlyDue={currentMonthlyDue}
        currentReductionDh={currentReductionDh}
        levelPlans={levelPlans}
        levelGroups={levelGroups}
        monthTotals={monthTotals}
        canSeeMoney={canSeeMoney}
      />
    </>
  );
}
