"use client";

import { createContext, useContext } from "react";
import { currentMonth } from "@/lib/dates";

const WorkingMonth = createContext<string | null>(null);

/** Le mois ouvert au centre, connu de tous les écrans. */
export function WorkingMonthProvider({ month, children }: { month: string; children: React.ReactNode }) {
  return <WorkingMonth.Provider value={month}>{children}</WorkingMonth.Provider>;
}

export const useWorkingMonth = () => useContext(WorkingMonth) ?? currentMonth();
