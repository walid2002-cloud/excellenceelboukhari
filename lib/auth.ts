import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/roles";

export type Profile = {
  id: string;
  full_name: string;
  role: Role;
  phone: string | null;
  active: boolean;
};

export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, phone, active")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.active) redirect("/login?erreur=acces");
  return { supabase, profile: profile as Profile };
});

export async function requireRoles(roles: Role[]) {
  const context = await requireUser();
  if (!roles.includes(context.profile.role)) redirect("/");
  return context;
}
