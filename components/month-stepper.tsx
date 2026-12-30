"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useWorkingMonth } from "@/components/working-month";
import { formatMonth, monthInputValue, shiftMonth } from "@/lib/dates";

/** Choix du mois : ‹ mois précédent · nom du mois (cliquable) · mois suivant › · retour au mois en cours. */
export function MonthStepper({
  value,
  onChange,
  label = "الشهر",
}: {
  value: string; // AAAA-MM
  onChange: (next: string) => void;
  label?: string;
}) {
  const now = useWorkingMonth();
  const month = /^\d{4}-\d{2}$/.test(value) ? `${value}-01` : now;
  const name = formatMonth(month).replace(/^./, (c) => c.toUpperCase());
  const go = (delta: number) => onChange(monthInputValue(shiftMonth(month, delta)));

  return (
    <div className="month-stepper" role="group" aria-label={label}>
      <button type="button" className="month-step" onClick={() => go(-1)} aria-label="الشهر اللي فات" title="الشهر اللي فات">
        <ChevronLeft size={18} className="flip-rtl" />
      </button>
      <label className="month-current" title="ختار الشهر">
        <span key={month} className="month-current-text">{name}</span>
        <input
          type="month"
          value={monthInputValue(month)}
          onChange={(event) => event.target.value && onChange(event.target.value)}
          aria-label={label}
        />
      </label>
      <button type="button" className="month-step" onClick={() => go(1)} aria-label="الشهر الجاي" title="الشهر الجاي">
        <ChevronRight size={18} className="flip-rtl" />
      </button>
      {month !== now ? (
        <button type="button" className="month-today" onClick={() => onChange(monthInputValue(now))}>
          هاد الشهر
        </button>
      ) : null}
    </div>
  );
}
