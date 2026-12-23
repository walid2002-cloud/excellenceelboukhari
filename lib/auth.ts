import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { homeFor, type Role } from "@/lib/roles";

export type Profile = {
  id: string;
  full_name: string;
  role: Role;
  phone: string | null;
  active: boolean;
};

const profileCache = new Map<string, { profile: Profile; expiresAt: number }>();
// Court : un compte désactivé perd l'accès en moins d'une minute.
const PROFILE_TTL_MS = 45_000;

export function clearProfileCache(userId?: string) {
  if (userId) profileCache.delete(userId);
  else profileCache.clear();
}

const loadUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  const cached = profileCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return { supabase, profile: cached.profile };
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, phone, active")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.active) redirect("/login?erreur=acces");
  const typed = profile as Profile;
  profileCache.set(userId, { profile: typed, expiresAt: Date.now() + PROFILE_TTL_MS });
  return { supabase, profile: typed };
});

/** Compte connecté de l'équipe. Le compte partagé « Espace élèves » n'a accès qu'à son espace. */
export const requireUser = cache(async () => {
  const context = await loadUser();
  if (context.profile.role === "kiosk" || context.profile.role === "viewer") redirect(homeFor(context.profile.role));
  return context;
});

/** Compte partagé « Espace élèves » (l'admin peut aussi l'ouvrir pour vérifier). */
export async function requireKiosk() {
  const context = await loadUser();
  if (context.profile.role !== "kiosk" && context.profile.role !== "admin") redirect("/");
  return context;
}

/** Compte « voir seulement » en darija (l'admin peut aussi ouvrir la page pour vérifier). */
export async function requireViewer() {
  const context = await loadUser();
  if (context.profile.role !== "viewer" && context.profile.role !== "admin") redirect("/");
  return context;
}

export async function requireRoles(roles: Role[]) {
  const context = await requireUser();
  if (!roles.includes(context.profile.role)) redirect("/");
  return context;
}
