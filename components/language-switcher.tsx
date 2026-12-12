"use client";

import { useTransition } from "react";
import { setLocale } from "@/lib/actions";
import type { Locale } from "@/lib/i18n/messages";

export function LanguageSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const [pending, startTransition] = useTransition();
  const next: Locale = locale === "ar" ? "fr" : "ar";

  return (
    <button
      type="button"
      className="lang-switch"
      disabled={pending}
      onClick={() => startTransition(() => setLocale(next))}
      aria-label={label}
    >
      <span className={locale === "fr" ? "lang-opt active" : "lang-opt"} lang="fr">FR</span>
      <span className={locale === "ar" ? "lang-opt active" : "lang-opt"} lang="ar">ع</span>
    </button>
  );
}
