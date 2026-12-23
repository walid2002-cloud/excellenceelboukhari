"use client";

import { useMemo, useState } from "react";
import { KeyRound, Power, Search, ShieldCheck, UserPlus, X } from "lucide-react";
import { inviteMember, resetMemberPassword, setMemberActiveAction } from "@/lib/actions";
import { StateForm, Submit } from "@/components/ui";

export type TeamMember = {
  id: string;
  name: string;
  role: string;
  roleLabel: string;
  active: boolean;
  phone: string | null;
  isMe: boolean;
};

const ROLES = [
  { value: "secretary", label: "Secrétaire", hint: "Inscriptions, encaissements, retards" },
  { value: "associate", label: "Associé", hint: "Voit les chiffres et les bilans" },
  { value: "absences", label: "Absences", hint: "Saisit seulement les présences" },
  { value: "kiosk", label: "Espace élèves", hint: "Compte partagé : l'élève corrige son nom et met sa photo" },
  { value: "viewer", label: "Voir seulement (darija)", hint: "Une seule page en darija : salaires, élèves par prof, argent du jour et du mois. Ne peut rien modifier" },
  { value: "admin", label: "Administrateur", hint: "Accès complet, gère l'équipe" },
];

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function newPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const values = new Uint32Array(10);
  crypto.getRandomValues(values);
  return Array.from(values, (v) => chars[v % chars.length]).join("");
}

function MemberCard({ member, index }: { member: TeamMember; index: number }) {
  const [showReset, setShowReset] = useState(false);
  const [password, setPassword] = useState("");
  return (
    <article
      className={`team-card role-${member.role}${member.active ? "" : " is-off"}`}
      style={{ animationDelay: `${Math.min(index, 8) * 0.05}s` }}
    >
      <div className="team-card-top">
        <span className="team-avatar" aria-hidden="true">{initials(member.name)}</span>
        <div className="team-who">
          <strong>{member.name}{member.isMe ? <em className="team-me">vous</em> : null}</strong>
          <span className="team-role">{member.roleLabel}</span>
        </div>
        <span className={member.active ? "team-status on" : "team-status off"}>
          {member.active ? "Actif" : "Désactivé"}
        </span>
      </div>
      {member.phone ? <p className="team-phone muted">{member.phone}</p> : null}

      {showReset ? (
        <StateForm action={resetMemberPassword} className="team-reset">
          <input type="hidden" name="id" value={member.id} />
          <label className="field">
            Nouveau mot de passe
            <div className="team-reset-row">
              <input name="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="btn-quiet" onClick={() => setPassword(newPassword())}>Générer</button>
            </div>
          </label>
          <div className="team-actions">
            <Submit>Enregistrer</Submit>
            <button type="button" className="btn-quiet" onClick={() => setShowReset(false)}>Annuler</button>
          </div>
        </StateForm>
      ) : (
        <div className="team-actions">
          <button type="button" className="btn-ghost" onClick={() => setShowReset(true)}>
            <KeyRound size={15} aria-hidden="true" /> Mot de passe
          </button>
          {member.isMe ? null : (
            <StateForm action={setMemberActiveAction} className="team-inline">
              <input type="hidden" name="id" value={member.id} />
              <input type="hidden" name="active" value={member.active ? "false" : "true"} />
              <Submit variant={member.active ? "btn-ghost team-off-btn" : "btn-ghost team-on-btn"}>
                {member.active ? "Désactiver" : "Réactiver"}
              </Submit>
            </StateForm>
          )}
        </div>
      )}
    </article>
  );
}

export function TeamPanel({ members }: { members: TeamMember[] }) {
  const [inviting, setInviting] = useState(false);
  const [role, setRole] = useState("secretary");
  const [password, setPassword] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "on" | "off">("all");

  const counts = useMemo(
    () => ({ all: members.length, on: members.filter((m) => m.active).length, off: members.filter((m) => !m.active).length }),
    [members],
  );
  const visible = members.filter((m) => {
    if (filter === "on" && !m.active) return false;
    if (filter === "off" && m.active) return false;
    const q = query.trim().toLowerCase();
    return !q || `${m.name} ${m.roleLabel}`.toLowerCase().includes(q);
  });

  return (
    <>
      <div className="team-head">
        <div>
          <p className="kicker">Administration</p>
          <h1>Équipe</h1>
          <p className="lead">Les comptes sont créés ici par l&apos;admin. Donnez le mot de passe en privé.</p>
        </div>
        <button type="button" className="btn-blue team-invite-btn" onClick={() => setInviting((v) => !v)}>
          {inviting ? <X size={17} aria-hidden="true" /> : <UserPlus size={17} aria-hidden="true" />}
          {inviting ? "Fermer" : "Ajouter un membre"}
        </button>
      </div>

      {inviting ? (
        <section className="card team-invite">
          <h2><ShieldCheck size={18} aria-hidden="true" /> Nouveau membre</h2>
          <StateForm action={inviteMember} className="team-invite-form">
            <label className="field">Nom<input name="full_name" required placeholder="Ex. Saad" /></label>
            <label className="field">E-mail<input name="email" type="email" required placeholder="nom@exemple.com" /></label>
            <label className="field">
              Mot de passe temporaire
              <div className="team-reset-row">
                <input name="password" type="text" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8 caractères minimum" />
                <button type="button" className="btn-quiet" onClick={() => setPassword(newPassword())}>Générer</button>
              </div>
            </label>
            <fieldset className="team-roles">
              <legend>Rôle</legend>
              <input type="hidden" name="role" value={role} />
              {ROLES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`team-role-choice role-${item.value}${role === item.value ? " active" : ""}`}
                  onClick={() => setRole(item.value)}
                  aria-pressed={role === item.value}
                >
                  <strong>{item.label}</strong>
                  <span>{item.hint}</span>
                </button>
              ))}
            </fieldset>
            <div className="team-invite-submit"><Submit>Créer le compte</Submit></div>
          </StateForm>
        </section>
      ) : null}

      <div className="team-toolbar">
        <div className="month-review-tabs" role="tablist">
          {([["all", "Tous"], ["on", "Actifs"], ["off", "Désactivés"]] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} className={filter === key ? "seg-tab active" : "seg-tab"} onClick={() => setFilter(key)}>
              {label} <em>{counts[key]}</em>
            </button>
          ))}
        </div>
        <label className="month-review-search team-search">
          <Search size={16} aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Chercher un membre…" />
        </label>
      </div>

      <div className="team-grid">
        {visible.map((member, index) => <MemberCard key={member.id} member={member} index={index} />)}
        {visible.length === 0 ? <p className="muted">Aucun membre.</p> : null}
      </div>
      <p className="muted team-note"><Power size={13} aria-hidden="true" /> Un compte désactivé ne peut plus se connecter, mais son historique reste.</p>
    </>
  );
}
