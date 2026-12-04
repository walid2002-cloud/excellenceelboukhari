import Link from "next/link";
import { login } from "@/lib/actions";
import { isConfigured } from "@/lib/supabase/env";
import { Logo, StateForm, Submit } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const params = await searchParams;
  const ready = isConfigured();
  return (
    <main style={{ minHeight: "100vh", display: "grid" }} className="login-grid">
      <section style={{ background: "#524EFD", color: "white", padding: 28, display: "grid", alignContent: "center" }}>
        <Logo />
        <p style={{ maxWidth: 360, fontSize: 28, fontWeight: 700, lineHeight: 1.2 }}>Les meilleurs profs, au même endroit.</p>
      </section>
      <section style={{ padding: 24, display: "grid", alignContent: "center" }}>
        <p className="kicker">Espace équipe</p>
        <h1>Connexion</h1>
        <p className="lead">L'inscription publique est fermée. L'administrateur crée les comptes.</p>
        {params.erreur ? <p className="form-error">Ce compte n'est pas autorisé.</p> : null}
        {ready ? (
          <StateForm action={login} className="form-grid" >
            <label className="field">E-mail<input name="email" type="email" autoComplete="username" required /></label>
            <label className="field">Mot de passe<input name="password" type="password" autoComplete="current-password" required /></label>
            <Submit>Entrer</Submit>
          </StateForm>
        ) : (
          <div className="callout">
            <strong>Configuration incomplète</strong>
            <p>Renseignez les clés Supabase dans `.env.local`, appliquez la migration, puis créez le premier administrateur.</p>
          </div>
        )}
        <p className="muted"><Link href="/setup">Créer le premier administrateur</Link></p>
      </section>
      <style>{`@media (min-width: 900px) { .login-grid { grid-template-columns: 1.1fr 0.9fr; } }`}</style>
    </main>
  );
}
