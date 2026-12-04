import { setupAdmin } from "@/lib/actions";
import { isConfigured } from "@/lib/supabase/env";
import { Logo, StateForm, Submit } from "@/components/ui";

export default function SetupPage() {
  const ready = isConfigured();
  const enabled = process.env.ALLOW_BOOTSTRAP !== "false";
  return (
    <main className="page" style={{ maxWidth: 640, margin: "0 auto" }}>
      <div style={{ background: "#1B1764", borderRadius: 20, padding: 12, width: "fit-content" }}>
        <Logo className="brand-lockup" />
      </div>
      <p className="kicker">Démarrage</p>
      <h1>Premier administrateur</h1>
      <p className="lead">Cette page ne fonctionne qu'une fois, tant qu'aucun administrateur n'existe.</p>
      {!ready || !enabled ? (
        <div className="callout"><strong>Indisponible</strong><p>Vérifiez les clés Supabase et laissez ALLOW_BOOTSTRAP à true pour la première création.</p></div>
      ) : (
        <StateForm action={setupAdmin} className="form-grid">
          <label className="field">Secret de démarrage<input name="secret" type="password" required /></label>
          <label className="field">Nom<input name="full_name" required /></label>
          <label className="field">E-mail<input name="email" type="email" required /></label>
          <label className="field">Mot de passe<input name="password" type="password" minLength={8} required /></label>
          <Submit>Créer le compte</Submit>
        </StateForm>
      )}
    </main>
  );
}
