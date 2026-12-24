import "server-only";
import type { Locale } from "@/lib/i18n/messages";

/** L'application n'a qu'une langue : la darija. */
export async function getLocale(): Promise<Locale> {
  return "ar";
}
