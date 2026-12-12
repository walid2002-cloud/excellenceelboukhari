"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Banknote,
  ChevronDown,
  GraduationCap,
  Home,
  LogOut,
  Menu,
  MoreHorizontal,
  Plus,
  Users,
  X,
} from "lucide-react";
import { logout } from "@/lib/actions";
import type { Profile } from "@/lib/auth";
import { getMessages, type Locale, type Messages } from "@/lib/i18n/core";
import { isStaff, type Role } from "@/lib/roles";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo } from "@/components/ui";

type NavItem = { href: string; label: string; roles: Role[]; match?: (pathname: string) => boolean };
type NavSection = { id: string; label: string; items: NavItem[] };

function buildSections(m: Messages): NavSection[] {
  return [
    {
      id: "accueil",
      label: m.sections.accueil,
      items: [{ href: "/", label: m.nav.dashboard, roles: ["admin", "secretary", "associate"] }],
    },
    {
      id: "scolarite",
      label: m.sections.scolarite,
      items: [
        {
          href: "/eleves",
          label: m.nav.groups,
          roles: ["admin", "secretary"],
          match: (pathname) => pathname.startsWith("/eleves") || pathname.startsWith("/groupes"),
        },
        {
          href: "/enseignants",
          label: m.nav.teachers,
          roles: ["admin"],
          match: (pathname) => pathname.startsWith("/enseignants"),
        },
        {
          href: "/profs",
          label: m.nav.teacherFollowUp,
          roles: ["admin", "secretary"],
          match: (pathname) => pathname.startsWith("/profs"),
        },
        { href: "/absences", label: m.nav.absences, roles: ["admin", "secretary", "absences"] },
      ],
    },
    {
      id: "finances",
      label: m.sections.finances,
      items: [
        { href: "/retards", label: m.nav.overdue, roles: ["admin", "secretary", "associate"] },
        {
          href: "/professeurs",
          label: m.nav.salaries,
          roles: ["admin", "associate"],
          match: (pathname) => pathname === "/professeurs" || pathname.startsWith("/professeurs/"),
        },
        { href: "/charges", label: m.nav.charges, roles: ["admin", "associate"] },
      ],
    },
    {
      id: "admin",
      label: m.sections.admin,
      items: [
        { href: "/tarifs", label: m.nav.tariffs, roles: ["admin"] },
        { href: "/parametres", label: m.nav.settings, roles: ["admin"] },
        { href: "/equipe", label: m.nav.team, roles: ["admin"] },
      ],
    },
  ];
}

function visibleSections(role: Role, m: Messages) {
  return buildSections(m)
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => item.roles.includes(role)),
    }))
    .filter((section) => section.items.length > 0);
}

function isActive(pathname: string, item: NavItem) {
  if (item.match) return item.match(pathname);
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function crumbFor(pathname: string, role: Role, m: Messages) {
  for (const section of visibleSections(role, m)) {
    for (const item of section.items) {
      if (isActive(pathname, item)) {
        return { section: section.label, page: item.label };
      }
    }
  }
  if (pathname.startsWith("/eleves/nouveau")) return { section: m.sections.scolarite, page: m.crumbs.inscription };
  if (pathname.startsWith("/eleves/niveaux/")) return { section: m.sections.scolarite, page: m.crumbs.group };
  if (pathname.startsWith("/enseignants/niveaux/")) return { section: m.sections.scolarite, page: m.nav.teachers };
  if (pathname.startsWith("/groupes/")) return { section: m.sections.scolarite, page: m.crumbs.class };
  if (/^\/eleves\/[^/]+$/.test(pathname)) return { section: m.sections.scolarite, page: m.crumbs.student };
  if (pathname.startsWith("/professeurs/")) return { section: m.sections.finances, page: m.crumbs.salarySheet };
  return { section: m.sections.accueil, page: m.crumbs.excellence };
}

function roleLabel(role: Role, m: Messages) {
  return m.roles[role];
}

function SideNav({
  profile,
  openSections,
  toggle,
  onNavigate,
  pendingHref,
  onSelectHref,
  m,
}: {
  profile: Profile;
  openSections: Record<string, boolean>;
  toggle: (id: string) => void;
  onNavigate?: () => void;
  pendingHref?: string | null;
  onSelectHref?: (href: string) => void;
  m: Messages;
}) {
  const pathname = usePathname();
  const effectivePath = pendingHref ?? pathname;
  return (
    <>
      <Logo className="brand-lockup brand-compact" />
      <nav className="side-nav">
        {visibleSections(profile.role, m).map((section) => {
          const open = openSections[section.id] !== false;
          const sectionActive = section.items.some((item) => isActive(effectivePath, item));
          return (
            <div key={section.id} className={`nav-section${sectionActive ? " has-active" : ""}`}>
              <button type="button" className="nav-section-title" onClick={() => toggle(section.id)} aria-expanded={open}>
                <span>{section.label}</span>
                <ChevronDown size={14} className={open ? "chev open" : "chev"} />
              </button>
              {open ? (
                <div className="nav-sub">
                  {section.items.map((item) => {
                    const active = isActive(effectivePath, item);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={active ? "nav-link active" : "nav-link"}
                        onClick={() => {
                          if (item.href !== pathname) onSelectHref?.(item.href);
                          onNavigate?.();
                        }}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>
      <div className="side-user">
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
          {profile.role === "admin" || profile.full_name.toLowerCase().includes("reda") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/brand/reda.jpg?v=2"
              alt={profile.full_name}
              style={{
                width: 48,
                height: 48,
                borderRadius: "50%",
                objectFit: "cover",
                objectPosition: "center",
                border: "2px solid rgba(255,255,255,0.45)",
                flexShrink: 0,
              }}
            />
          ) : null}
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: "block", lineHeight: 1.2 }}>{profile.full_name}</strong>
            <p className="muted" style={{ color: "#EFEEFF", margin: 0, fontSize: 12 }}>{roleLabel(profile.role, m)}</p>
          </div>
        </div>
        <form action={logout}>
          <button className="nav-link" type="submit"><LogOut size={16} strokeWidth={2} /> {m.nav.logout}</button>
        </form>
      </div>
    </>
  );
}

function OpsMenu({ staff, m }: { staff: boolean; m: Messages }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (!staff) return null;
  return (
    <div className="ops-menu" ref={ref}>
      <button type="button" className="btn-blue ops-trigger" onClick={() => setOpen((value) => !value)}>
        <Plus size={16} /> {m.ops.new}
      </button>
      {open ? (
        <div className="ops-panel">
          <Link href="/eleves/nouveau" onClick={() => setOpen(false)}>{m.ops.enroll}</Link>
          <Link href="/paiements?nouveau=1" onClick={() => setOpen(false)}>{m.ops.collect}</Link>
        </div>
      ) : null}
    </div>
  );
}

export function Shell({
  profile,
  locale,
  children,
}: {
  profile: Profile;
  locale: Locale;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);
  const m = useMemo(() => getMessages(locale), [locale]);
  const crumb = useMemo(() => crumbFor(pendingHref ?? pathname, profile.role, m), [pendingHref, pathname, profile.role, m]);
  const [drawer, setDrawer] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    accueil: true,
    scolarite: true,
    finances: true,
    admin: true,
  });
  const staff = isStaff(profile.role);

  function toggle(id: string) {
    setOpenSections((current) => ({ ...current, [id]: current[id] === false }));
  }

  const mobile = profile.role === "absences"
    ? [{ href: "/absences", label: m.nav.absences, icon: Users }]
    : staff
    ? [
        { href: "/", label: m.nav.home, icon: Home },
        { href: "/eleves", label: m.nav.groups, icon: Users },
        { href: "/absences", label: m.nav.absences, icon: AlertCircle },
      ]
    : [
        { href: "/", label: m.nav.home, icon: Home },
        { href: "/retards", label: m.nav.overdue, icon: AlertCircle },
        { href: "/professeurs", label: m.nav.salaries, icon: GraduationCap },
      ];

  return (
    <div className="app-shell">
      {pendingHref ? <div className="nav-progress-bar" aria-hidden="true" /> : null}
      <aside className="sidebar">
        <SideNav
          profile={profile}
          openSections={openSections}
          toggle={toggle}
          pendingHref={pendingHref}
          onSelectHref={setPendingHref}
          m={m}
        />
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="menu-btn hide-desktop" type="button" aria-label={m.nav.openMenu} onClick={() => setDrawer(true)}>
            <Menu />
          </button>
          <Logo className="brand-lockup hide-desktop" on="light" />
          <div className="topbar-meta">
            <nav className="breadcrumb" aria-label={m.nav.breadcrumb}>
              <span>{crumb.section}</span>
              <span className="bc-sep">/</span>
              <strong>{crumb.page}</strong>
            </nav>
            <div className="topbar-actions">
              <LanguageSwitcher locale={locale} label={m.langToggle} />
              <OpsMenu staff={staff} m={m} />
            </div>
          </div>
        </header>
        {drawer ? (
          <div className="drawer" onClick={() => setDrawer(false)}>
            <nav onClick={(event) => event.stopPropagation()}>
              <button className="menu-btn" type="button" aria-label={m.nav.closeMenu} onClick={() => setDrawer(false)}><X /></button>
              <SideNav
                profile={profile}
                openSections={openSections}
                toggle={toggle}
                pendingHref={pendingHref}
                onSelectHref={setPendingHref}
                onNavigate={() => setDrawer(false)}
                m={m}
              />
            </nav>
          </div>
        ) : null}
        {children}
        <nav className="mobile-bar">
          {mobile.map((item) => {
            const Icon = item.icon;
            const effectivePath = pendingHref ?? pathname;
            const active = item.href === "/" ? effectivePath === "/" : effectivePath === item.href || effectivePath.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={active ? "mobile-link active" : "mobile-link"}
                onClick={() => {
                  if (item.href !== pathname) setPendingHref(item.href);
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button type="button" className="mobile-link" onClick={() => setDrawer(true)}>
            <MoreHorizontal size={18} />
            <span>{m.nav.more}</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
