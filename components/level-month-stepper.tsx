"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { MonthStepper } from "@/components/month-stepper";

/** Change le mois affiché de la page d'un groupe (paramètre ?mois=AAAA-MM) : ‹ novembre · décembre ›. */
export function LevelMonthStepper({ levelId, value }: { levelId: string; value: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className={pending ? "level-month is-loading" : "level-month"}>
      <MonthStepper
        value={value}
        label="Mois affiché"
        onChange={(next) => startTransition(() => router.push(`/eleves/niveaux/${levelId}?mois=${next}`))}
      />
    </div>
  );
}
