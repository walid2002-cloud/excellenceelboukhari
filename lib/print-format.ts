import * as dates from "@/lib/dates";
import * as format from "@/lib/format";

// Les PDF restent en français : leurs polices ne savent pas assembler les lettres arabes.
export const formatMonth = (month: string) => dates.formatMonth(month, "fr-MA");
export const formatDay = (iso: string) => dates.formatDay(iso, "fr-MA");
export const formatDh = (amount: number) => format.formatDh(amount, "fr");
export const levelLabel = (code: string) => format.levelLabel(code, "fr");
export const methodLabel = (method: string) => format.methodLabel(method, "fr");
export const statusLabel = (status: Parameters<typeof format.statusLabel>[0]) => format.statusLabel(status, "fr");
