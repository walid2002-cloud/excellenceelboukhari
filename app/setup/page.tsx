import { notFound } from "next/navigation";
import { setupAdmin } from "@/lib/actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { isConfigured, serviceKey } from "@/lib/supabase/env";
import { Logo, StateForm, Submit } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Vrai dès qu'un administrateur actif existe : la page de démarrage disparaît alors complètement. */
async function adminExists(): Promise<boolean> {
  if (!serviceKey()) return false;
  try {
    const { count } = await createAdminClient()
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("active", true);
    return (count ?? 0) > 0;
  } catch {
    return false;
  }
}

export default async function SetupPage() {
  if (await adminExists()) notFound();
  const ready = isConfigured();
  const enabled = process.env.ALLOW_BOOTSTRAP !== "false";
  return (
    <main className="page" style={{ maxWidth: 640, margin: "0 auto" }}>
      <div style={{ background: "#1B1764", borderRadius: 20, padding: 12, width: "fit-content" }}>
        <Logo className="brand-lockup" />
      </div>
      <p className="kicker">البداية</p>
      <h1>أول مدير</h1>
      <p className="lead">هاد الصفحة كتخدم مرة وحدة، حتى يتصاوب أول مدير.</p>
      {!ready || !enabled ? (
        <div className="callout"><strong>ما خداماش</strong><p>تأكد من سوارت Supabase وخلي ALLOW_BOOTSTRAP على true.</p></div>
      ) : (
        <StateForm action={setupAdmin} className="form-grid">
          <label className="field">كلمة سر البداية<input name="secret" type="password" required /></label>
          <label className="field">السمية كاملة<input name="full_name" required /></label>
          <label className="field">الإيميل<input name="email" type="email" required /></label>
          <label className="field">كلمة السر<input name="password" type="password" minLength={8} required /></label>
          <Submit>صاوب الحساب</Submit>
        </StateForm>
      )}
    </main>
  );
}
