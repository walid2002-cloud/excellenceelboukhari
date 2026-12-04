"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  Banknote,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  PieChart,
  Settings,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { logout } from "@/lib/actions";
import type { Profile } from "@/lib/auth";
import { roleLabel } from "@/lib/format";
import { canSeePayroll, isStaff } from "@/lib/roles";
import { Logo } from "@/components/ui";

const items = [
  { href: "/", label: "Tableau de bord", icon: LayoutDashboard, roles: ["admin", "secretary", "associate"] },
  { href: "/eleves", label: "Élèves", icon: Users, roles: ["admin", "secretary"] },
  { href: "/groupes", label: "Groupes", icon: UsersRound, roles: ["admin", "secretary"] },
  { href: "/paiements", label: "Paiements", icon: Banknote, roles: ["admin", "secretary"] },
  { href: "/retards", label: "Retards", icon: AlertCircle, roles: ["admin", "secretary", "associate"] },
  { href: "/professeurs", label: "Professeurs", icon: GraduationCap, roles: ["admin", "associate"] },
  { href: "/bilans", label: "Bilans", icon: PieChart, roles: ["admin", "associate"] },
  { href: "/parametres", label: "Paramètres", icon: Settings, roles: ["admin"] },
  { href: "/equipe", label: "Équipe", icon: Users, roles: ["admin"] },
];

function Nav({ profile, onNavigate }: { profile: Profile; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <>
      <Logo />
      {isStaff(profile.role) ? (
        <div className="side-actions">
          <Link className="btn-blue" href="/eleves/nouveau" onClick={onNavigate}>Inscrire un élève</Link>
          <Link className="btn-rose" href="/paiements" onClick={onNavigate}>Encaisser un paiement</Link>
        </div>
      ) : null}
      {items.filter((item) => item.roles.includes(profile.role)).map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link key={item.href} href={item.href} className={active ? "nav-link active" : "nav-link"} onClick={onNavigate}>
            <Icon size={18} strokeWidth={2} />
            {item.label}
          </Link>
        );
      })}
      <div className="side-user">
        <strong>{profile.full_name}</strong>
        <p className="muted" style={{ color: "#EFEEFF" }}>{roleLabel(profile.role)}</p>
        <form action={logout}>
          <button className="nav-link" type="submit"><LogOut size={18} strokeWidth={2} /> Se déconnecter</button>
        </form>
      </div>
      {canSeePayroll(profile.role) ? null : null}
    </>
  );
}

export function Shell({ profile, children }: { profile: Profile; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Nav profile={profile} />
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="menu-btn" type="button" aria-label="Ouvrir le menu" onClick={() => setOpen(true)}>
            <Menu />
          </button>
          <Logo className="brand-lockup" />
          <span style={{ width: 44 }} />
        </header>
        {open ? (
          <div className="drawer" onClick={() => setOpen(false)}>
            <nav onClick={(event) => event.stopPropagation()}>
              <button className="menu-btn" type="button" aria-label="Fermer" onClick={() => setOpen(false)}><X /></button>
              <Nav profile={profile} onNavigate={() => setOpen(false)} />
            </nav>
          </div>
        ) : null}
        {children}
        {isStaff(profile.role) ? (
          <div className="mobile-bar">
            <Link className="btn-blue" href="/eleves/nouveau">Inscrire</Link>
            <Link className="btn-rose" href="/paiements">Encaisser</Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
