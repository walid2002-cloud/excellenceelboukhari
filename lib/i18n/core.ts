import { messages, type Locale, type Messages } from "@/lib/i18n/messages";

export type { Locale, Messages };
export { messages, LOCALE_COOKIE, isLocale } from "@/lib/i18n/messages";

export function localeDir(locale: Locale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}

export function localeTag(locale: Locale): string {
  return locale === "ar" ? "ar-MA" : "fr-MA";
}

export function getMessages(locale: Locale): Messages {
  return messages[locale] as Messages;
}

type PathValue<T, P extends string> = P extends `${infer K}.${infer Rest}`
  ? K extends keyof T
    ? PathValue<T[K], Rest>
    : never
  : P extends keyof T
    ? T[P]
    : never;

export function t<P extends string>(locale: Locale, path: P): PathValue<Messages, P> | string {
  const parts = path.split(".");
  let current: unknown = messages[locale];
  for (const part of parts) {
    if (!current || typeof current !== "object" || !(part in current)) {
      current = messages.fr;
      for (const fallback of parts) {
        if (!current || typeof current !== "object" || !(fallback in current)) return path;
        current = (current as Record<string, unknown>)[fallback];
      }
      break;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return (typeof current === "string" ? current : path) as PathValue<Messages, P> | string;
}

export function createT(locale: Locale) {
  return <P extends string>(path: P) => t(locale, path);
}
