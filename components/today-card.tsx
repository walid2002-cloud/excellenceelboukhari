import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { DayDetails } from "@/components/day-details";
import { LanguageSwitcher } from "@/components/language-switcher";
import { formatDay } from "@/lib/dates";
import type { DailyOverview } from "@/lib/domain/simple-overview";
import { localeDir, localeTag, type Locale } from "@/lib/i18n/core";

const TEXT = {
  ar: {
    days: ["اليوم", "البارح"], nav: "النهار", currency: "درهم", toggle: "Français", close: "سدّ",
    in: ["شحال دخل اليوم", "شحال دخل البارح"],
    out: ["شحال خرج اليوم", "شحال خرج البارح"],
    left: ["شحال بقات فيها اليوم", "شحال بقات فيها البارح"],
    seeIn: "شوف شكون خلّص", seeOut: "شوف المصاريف",
    noIn: "ما خلّص حتى تلميذ فهاد النهار", noOut: "ما كاين حتى مصروف فهاد النهار",
    total: "المجموع", registered: "التلامذ اللي تسجلو",
  },
  fr: {
    days: ["Aujourd'hui", "Hier"], nav: "Jour", currency: "DH", toggle: "العربية", close: "Fermer",
    in: ["Entré aujourd'hui", "Entré hier"],
    out: ["Sorti aujourd'hui", "Sorti hier"],
    left: ["reste aujourd'hui", "reste hier"],
    seeIn: "Voir les paiements", seeOut: "Voir les dépenses",
    noIn: "Aucun paiement ce jour-là", noOut: "Aucune dépense ce jour-là",
    total: "Total", registered: "Élèves inscrits",
  },
} as const;

/** La journée en trois chiffres : entré, sorti, reste dans la caisse. */
export function TodayCard({ overview, day, yesterday, locale }: {
  overview: DailyOverview; day: string; yesterday: boolean; locale: Locale;
}) {
  const t = TEXT[locale];
  const which = yesterday ? 1 : 0;
  const dir = localeDir(locale);
  const date = formatDay(day, localeTag(locale));
  const { in: entered, out, left } = overview.day;
  // Montant toujours écrit de gauche à droite : le signe moins reste à gauche du nombre, même en arabe.
  const money = (value: number) => (
    <span className="ch-money"><bdi dir="ltr"><CountUp value={value} /></bdi> <small>{t.currency}</small></span>
  );
  const amount = (value: number) => `${value.toLocaleString("fr-FR")} ${t.currency}`;

  return (
    <section className="ch-hero" aria-labelledby="ch-day" dir={dir} lang={localeTag(locale)}>
      <div className="ch-day-head">
        <div>
          <h2 id="ch-day">{t.days[which]}</h2>
          <p className="ch-date">{date}</p>
        </div>
        <LanguageSwitcher locale={locale} label={t.toggle} />
      </div>
      <nav className="ch-switch" aria-label={t.nav}>
        <Link href="/chouf" scroll={false} aria-current={yesterday ? undefined : "true"}>{t.days[0]}</Link>
        <Link href="/chouf?jour=hier" scroll={false} aria-current={yesterday ? "true" : undefined}>{t.days[1]}</Link>
      </nav>
      <div className="ch-three" key={day}>
        <DayDetails tone="in" dir={dir} close={t.close} title={t.in[which]} date={date} action={t.seeIn} empty={t.noIn}
          rows={overview.dailyPayments.map(({ name, level, amount: paid }) => ({ label: level ? `${name} · ${level}` : name, detail: amount(paid) }))}
          total={`${t.total}: ${amount(entered)}`}
          extra={overview.registrations.length ? {
            title: `${t.registered}: ${overview.registrations.length}`,
            rows: overview.registrations.map(({ name, level }) => ({ label: name, detail: level })),
          } : undefined}>
          <span className="ch-name"><ArrowDown size={24} strokeWidth={3} aria-hidden="true" /> {t.in[which]}</span>
          {money(entered)}
        </DayDetails>
        <DayDetails tone="out" dir={dir} close={t.close} title={t.out[which]} date={date} action={t.seeOut} empty={t.noOut}
          rows={overview.dailyCharges.map(({ label, amount: spent }) => ({ label, detail: amount(spent) }))}
          total={`${t.total}: ${amount(out)}`}>
          <span className="ch-name"><ArrowUp size={24} strokeWidth={3} aria-hidden="true" /> {t.out[which]}</span>
          {money(out)}
        </DayDetails>
        <div className={`ch-box${left < 0 ? " is-neg" : left > 0 ? " is-pos" : ""}`}>
          <span className="ch-name"><bdi>La Caisse</bdi>{locale === "fr" ? " : " : ": "}{t.left[which]}</span>
          {money(left)}
        </div>
      </div>
    </section>
  );
}
