import Link from "next/link";
import type { Messages } from "@/lib/i18n/core";
import type { Role } from "@/lib/roles";

type Tab = { id: "list" | "follow" | "salaries"; href: string; label: string; roles: Role[] };

/** Onglets communs aux pages Professeurs : liste, suivi des paiements, salaires. */
export function TeacherTabs({ role, active, m }: { role: Role; active: Tab["id"]; m: Messages }) {
  const tabs: Tab[] = [
    { id: "list", href: "/enseignants", label: m.nav.teacherList, roles: ["admin"] },
    { id: "follow", href: "/profs", label: m.nav.teacherFollowUpTab, roles: ["admin", "secretary"] },
    { id: "salaries", href: "/professeurs", label: m.nav.teacherSalariesTab, roles: ["admin", "associate"] },
  ];
  const visible = tabs.filter((tab) => tab.roles.includes(role));
  if (visible.length < 2) return null;
  return (
    <nav className="seg-tabs" aria-label={m.nav.teachers}>
      {visible.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          className={tab.id === active ? "seg-tab active" : "seg-tab"}
          aria-current={tab.id === active ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
