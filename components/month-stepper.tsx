"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { currentMonth, formatMonth, monthInputValue, shiftMonth } from "@/lib/dates";

/** Choix du mois : ‹ mois précédent · nom du mois (cliquable) · mois suivant › · retour au mois en cours. */
export function MonthStepper({
  value,
  onChange,
  label = "Mois",
}: {
  value: string; // AAAA-MM
  onChange: (next: string) => void;
  label?: string;
}) {
  const month = /^\d{4}-\d{2}$/.test(value) ? `${value}-01` : currentMonth();
  const now = currentMonth();
  const name = formatMonth(month).replace(/^./, (c) => c.toUpperCase());
  const go = (delta: number) => onChange(monthInputValue(shiftMonth(month, delta)));

  return (
    <div className="month-stepper" role="group" aria-label={label}>
      <button type="button" className="month-step" onClick={() => go(-1)} aria-label="Mois précédent" title="Mois précédent">
        <ChevronLeft size={18} className="flip-rtl" />
      </button>
      <label className="month-current" title="Choisir un mois">
        <span key={month} className="month-current-text">{name}</span>
        <input
          type="month"
          value={monthInputValue(month)}
          onChange={(event) => event.target.value && onChange(event.target.value)}
          aria-label={label}
        />
      </label>
      <button type="button" className="month-step" onClick={() => go(1)} aria-label="Mois suivant" title="Mois suivant">
        <ChevronRight size={18} className="flip-rtl" />
      </button>
      {month !== now ? (
        <button type="button" className="month-today" onClick={() => onChange(monthInputValue(now))}>
          Ce mois-ci
        </button>
      ) : null}
    </div>
  );
}
