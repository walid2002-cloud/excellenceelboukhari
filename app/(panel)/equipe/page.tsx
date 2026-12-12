import { inviteMember, resetMemberPassword, setMemberActiveAction } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { roleLabel } from "@/lib/format";
import type { Role } from "@/lib/roles";
import { StateForm, Submit } from "@/components/ui";

export default async function TeamPage() {
  const { supabase } = await requireRoles(["admin"]);
  const { data: members } = await supabase.from("profiles").select("id, full_name, role, active, phone").order("full_name");
  return (
    <>
      <p className="kicker">Accès</p>
      <h1>Équipe</h1>
      <p className="lead">Aucun visiteur ne peut créer son compte. Transmettez le mot de passe temporaire en privé.</p>
      <section className="card">
        <h2>Inviter</h2>
        <StateForm action={inviteMember} className="form-grid two">
          <label className="field">Nom<input name="full_name" required /></label>
          <label className="field">E-mail<input name="email" type="email" required /></label>
          <label className="field">Mot de passe temporaire<input name="password" type="text" minLength={8} required /></label>
          <label className="field">Rôle
            <select name="role" defaultValue="secretary">
              <option value="secretary">Secrétaire</option>
              <option value="associate">Associé</option>
              <option value="absences">Absences (saisie des présences)</option>
              <option value="admin">Administrateur</option>
            </select>
          </label>
          <Submit>Créer le compte</Submit>
        </StateForm>
      </section>
      <div className="list" style={{ marginTop: 16 }}>
        {(members ?? []).map((member) => (
          <article key={member.id} className="card">
            <strong>{member.full_name}</strong>
            <p className="muted">{roleLabel(member.role as Role)} · {member.active ? "Actif" : "Désactivé"}</p>
            <StateForm action={setMemberActiveAction} className="row">
              <input type="hidden" name="id" value={member.id} />
              <input type="hidden" name="active" value={member.active ? "false" : "true"} />
              <Submit variant="btn-ghost">{member.active ? "Désactiver" : "Réactiver"}</Submit>
            </StateForm>
            <StateForm action={resetMemberPassword} className="row">
              <input type="hidden" name="id" value={member.id} />
              <label className="field">Nouveau mot de passe<input name="password" minLength={8} required /></label>
              <Submit variant="btn-ghost">Réinitialiser</Submit>
            </StateForm>
          </article>
        ))}
      </div>
    </>
  );
}
