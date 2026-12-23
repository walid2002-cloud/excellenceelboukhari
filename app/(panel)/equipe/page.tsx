import { requireRoles } from "@/lib/auth";
import { roleLabel } from "@/lib/format";
import type { Role } from "@/lib/roles";
import { TeamPanel, type TeamMember } from "@/components/team-panel";

const ROLE_ORDER: Record<string, number> = { admin: 0, associate: 1, secretary: 2, absences: 3, viewer: 4, kiosk: 5 };

export default async function TeamPage() {
  const { supabase, profile } = await requireRoles(["admin"]);
  const { data } = await supabase.from("profiles").select("id, full_name, role, active, phone").order("full_name");
  const members: TeamMember[] = (data ?? [])
    .map((member) => ({
      id: member.id,
      name: member.full_name ?? "",
      role: member.role,
      roleLabel: roleLabel(member.role as Role),
      active: Boolean(member.active),
      phone: member.phone ?? null,
      isMe: member.id === profile.id,
    }))
    .sort((a, b) => Number(b.active) - Number(a.active) || (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || a.name.localeCompare(b.name, "fr"));
  return <TeamPanel members={members} />;
}
