import Link from "next/link";
import { login } from "@/lib/actions";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { isConfigured } from "@/lib/supabase/env";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo, StateForm, Submit } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const params = await searchParams;
  const locale = await getLocale();
  const m = getMessages(locale);
  const ready = isConfigured();
  const ar = locale === "ar";
  return (
    <main style={{ minHeight: "100vh", display: "grid" }} className="login-grid">
      <section style={{ background: "#524EFD", color: "white", padding: 28, display: "grid", alignContent: "center" }}>
        <Logo />
        <p style={{ maxWidth: 360, fontSize: 28, fontWeight: 700, lineHeight: 1.2 }}>
          {ar ? "أفضل الأساتذة، في مكان واحد." : "Les meilleurs profs, au même endroit."}
        </p>
      </section>
      <section style={{ padding: 24, display: "grid", alignContent: "center", gap: 8 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <p className="kicker">{ar ? "فضاء الفريق" : "Espace équipe"}</p>
          <LanguageSwitcher locale={locale} label={m.langToggle} />
        </div>
        <h1>{m.pages.login.title}</h1>
        <p className="lead">
          {ar
            ? "التسجيل العمومي مغلق. المدير هو من ينشئ الحسابات."
            : "L'inscription publique est fermée. L'administrateur crée les comptes."}
        </p>
        {params.erreur ? (
          <p className="form-error">{ar ? "هذا الحساب غير مسموح." : "Ce compte n'est pas autorisé."}</p>
        ) : null}
        {ready ? (
          <StateForm action={login} className="form-grid">
            <label className="field">{m.pages.login.email}<input name="email" type="email" autoComplete="username" required /></label>
            <label className="field">{m.pages.login.password}<input name="password" type="password" autoComplete="current-password" required /></label>
            <Submit>{m.pages.login.submit}</Submit>
          </StateForm>
        ) : (
          <div className="callout">
            <strong>{ar ? "إعداد غير مكتمل" : "Configuration incomplète"}</strong>
            <p>
              {ar
                ? "أدخل مفاتيح Supabase في `.env.local`، طبّق الهجرة، ثم أنشئ أول مدير."
                : "Renseignez les clés Supabase dans `.env.local`, appliquez la migration, puis créez le premier administrateur."}
            </p>
          </div>
        )}
        <p className="muted">
          <Link href="/setup">{ar ? "إنشاء أول مدير" : "Créer le premier administrateur"}</Link>
        </p>
        <span className="sr-only">{localeTag(locale)}</span>
      </section>
      <style>{`@media (min-width: 900px) { .login-grid { grid-template-columns: 1.1fr 0.9fr; } }`}</style>
    </main>
  );
}
