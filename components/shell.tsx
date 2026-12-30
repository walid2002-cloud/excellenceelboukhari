"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  AlertCircle,
  PhoneCall,
  ArrowLeft,
  BarChart3,
  Banknote,
  CalendarX,
  CameraOff,
  ChevronRight,
  GraduationCap,
  Home,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  Plus,
  Receipt,
  Search,
  Settings,
  Tags,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { logout } from "@/lib/actions";
import type { Profile } from "@/lib/auth";
import { getMessages, type Locale, type Messages } from "@/lib/i18n/core";
import { isStaff, type Role } from "@/lib/roles";
import { CommandPalette, openCommandPalette } from "@/components/command-palette";
import { getOverdueCounts } from "@/lib/overdue-actions";
import { Logo } from "@/components/ui";
import { followsMonth } from "@/components/month-bar";
import { MotionEffects } from "@/components/motion-effects";

type NavItem = {
  id: string;
  href: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  match?: (pathname: string) => boolean;
};
type NavSection = { id: string; label: string; items: NavItem[] };
type Crumb = { label: string; href?: string };

const MORE = "more";
const TEACHER_PREFIXES = ["/enseignants", "/profs", "/professeurs"];

/** Première page « Professeurs » accessible selon le rôle. */
export function teacherHomeFor(role: Role) {
  if (role === "secretary") return "/profs";
  return "/professeurs";
}

function buildSections(m: Messages, role: Role): NavSection[] {
  // Ce qui sert tous les jours d'abord ; le reste est rangé dans une partie repliée.
  return [
    {
      id: "main",
      label: "",
      items: [
        { id: "dashboard", href: "/", label: m.nav.dashboard, icon: LayoutDashboard, roles: ["admin", "secretary", "associate"] },
        {
          id: "groups",
          href: "/eleves",
          label: m.nav.groups,
          icon: Users,
          roles: ["admin", "secretary"],
          match: (pathname) => (pathname.startsWith("/eleves") && !pathname.startsWith("/eleves/espace")) || pathname.startsWith("/groupes"),
        },
        {
          id: "teachers",
          href: teacherHomeFor(role),
          label: m.nav.teachers,
          icon: GraduationCap,
          roles: ["admin", "secretary", "associate"],
          match: (pathname) => TEACHER_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)),
        },
        { id: "payments", href: "/paiements", label: m.nav.payments, icon: Receipt, roles: ["admin", "secretary"] },
        { id: "overdue", href: "/retards", label: m.nav.overdue, icon: AlertCircle, roles: ["admin", "secretary", "associate"] },
        { id: "gone", href: "/partis", label: m.nav.gone, icon: PhoneCall, roles: ["admin", "secretary", "associate"] },
        { id: "nophoto", href: "/sans-photo", label: m.nav.nophoto, icon: CameraOff, roles: ["admin", "secretary"] },
        { id: "charges", href: "/charges", label: m.nav.charges, icon: Wallet, roles: ["admin", "associate"] },
        { id: "absences", href: "/absences", label: m.nav.absences, icon: CalendarX, roles: ["admin", "secretary", "absences"] },
      ],
    },
    {
      id: MORE,
      label: "حوايج آخرين",
      items: [
        { id: "cash", href: "/caisse", label: m.nav.cash, icon: Landmark, roles: ["admin", "associate"] },
        { id: "reports", href: "/bilans", label: m.nav.reports, icon: BarChart3, roles: ["admin", "associate"] },
        { id: "tariffs", href: "/tarifs", label: m.nav.tariffs, icon: Tags, roles: ["admin"] },
        { id: "settings", href: "/parametres", label: m.nav.settings, icon: Settings, roles: ["admin"] },
        { id: "team", href: "/equipe", label: m.nav.team, icon: UsersRound, roles: ["admin"] },
        { id: "student-space", href: "/eleves/espace", label: m.roles.kiosk, icon: Camera, roles: ["admin", "secretary"] },
      ],
    },
  ];
}

function visibleSections(role: Role, m: Messages) {
  return buildSections(m, role)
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

function crumbsFor(pathname: string, role: Role, m: Messages): Crumb[] {
  const sections = visibleSections(role, m);
  const find = (id: string) => {
    for (const section of sections) {
      const item = section.items.find((entry) => entry.id === id);
      if (item) return { section, item };
    }
    return null;
  };
  const deep = (id: string, page: string): Crumb[] | null => {
    const hit = find(id);
    if (!hit) return null;
    return [{ label: m.sections.accueil, href: "/" }, { label: hit.item.label, href: hit.item.href }, { label: page }];
  };

  let trail: Crumb[] | null = null;
  if (pathname.startsWith("/eleves/nouveau")) trail = deep("groups", m.crumbs.inscription);
  else if (pathname.startsWith("/eleves/archives")) trail = deep("groups", m.studentFile.archivedFilter);
  else if (pathname.startsWith("/eleves/argent-mois")) trail = deep("groups", "فلوس آخر الشهر");
  else if (pathname.startsWith("/eleves/mois")) trail = deep("groups", "راجع شهر");
  else if (pathname.startsWith("/eleves/niveaux/")) trail = deep("groups", m.crumbs.group);
  else if (pathname.startsWith("/eleves/classes/") || pathname.startsWith("/groupes/")) trail = deep("groups", m.crumbs.class);
  else if (/^\/eleves\/[^/]+$/.test(pathname)) trail = deep("groups", m.crumbs.student);
  else if (pathname.startsWith("/enseignants/niveaux/")) trail = deep("teachers", m.crumbs.group);
  else if (pathname.startsWith("/professeurs/")) trail = deep("teachers", m.crumbs.salarySheet);
  else if (pathname.startsWith("/bilans/")) trail = deep("reports", "مقارنة");
  if (trail) return trail;

  for (const section of sections) {
    for (const item of section.items) {
      if (isActive(pathname, item)) return item.href === "/" ? [{ label: item.label }] : [{ label: m.sections.accueil, href: "/" }, { label: item.label }];
    }
  }
  return [{ label: m.sections.accueil }, { label: m.crumbs.excellence }];
}

function roleLabel(role: Role, m: Messages) {
  return m.roles[role];
}

type OverdueCounts = { overdue: number; gone: number; nophoto: number };
const OVERDUE_CACHE_KEY = "ee:overdue-counts";

/** Nombre d'élèves en retard, chargé après l'affichage pour ne pas ralentir la page. */
function useOverdueCount(enabled: boolean, pathname: string) {
  const [count, setCount] = useState<OverdueCounts | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((value) => value + 1);
    window.addEventListener("ee:data-changed", bump);
    return () => window.removeEventListener("ee:data-changed", bump);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    try {
      const cached = JSON.parse(sessionStorage.getItem(OVERDUE_CACHE_KEY) ?? "null") as { n: OverdueCounts; at: number } | null;
      if (cached) setCount(cached.n);
      // Sur Retards / Encaissements / fiche élève, on recompte toujours (un paiement vient peut-être d'être fait).
      const fresh = pathname.startsWith("/retards") || pathname.startsWith("/partis") || pathname.startsWith("/sans-photo") || pathname.startsWith("/paiements");
      if (cached && !fresh && Date.now() - cached.at < 3 * 60 * 1000) return;
    } catch {
      // stockage indisponible
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      getOverdueCounts()
        .then((n) => {
          if (cancelled || !n) return;
          setCount(n);
          try {
            sessionStorage.setItem(OVERDUE_CACHE_KEY, JSON.stringify({ n, at: Date.now() }));
          } catch {
            // stockage indisponible
          }
        })
        .catch(() => {});
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, pathname, tick]);
  return count;
}

/** Le mois choisi en haut reste choisi quand on passe d'une page à l'autre. */
function useMonthHref() {
  const mois = useSearchParams().get("mois");
  return (href: string) => {
    const [path, query] = href.split("?");
    return mois && followsMonth(path) ? `${path}?${query ? `${query}&` : ""}mois=${mois}` : href;
  };
}

function SideNav({
  profile,
  onNavigate,
  pendingHref,
  onSelectHref,
  overdueCount,
  m,
}: {
  profile: Profile;
  onNavigate?: () => void;
  pendingHref?: string | null;
  onSelectHref?: (href: string) => void;
  overdueCount: OverdueCounts | null;
  m: Messages;
}) {
  const pathname = usePathname();
  const monthHref = useMonthHref();
  const effectivePath = pendingHref ?? pathname;
  return (
    <>
      <Logo className="brand-lockup brand-compact" />
      <nav className="side-nav">
        {visibleSections(profile.role, m).map((section) => {
          const sectionActive = section.items.some((item) => isActive(effectivePath, item));
          return (
            <details key={section.id} className={`nav-section${sectionActive ? " has-active" : ""}`} open={section.id !== MORE || sectionActive}>
              <summary className="nav-section-title" hidden={section.id !== MORE}>{section.label}</summary>
              <div className="nav-sub">
                {section.items.map((item) => {
                  const active = isActive(effectivePath, item);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.id}
                      href={monthHref(item.href)}
                      className={active ? "nav-link active" : "nav-link"}
                      aria-current={active ? "page" : undefined}
                      onClick={() => {
                        if (item.href !== pathname) onSelectHref?.(item.href);
                        onNavigate?.();
                      }}
                    >
                      <Icon size={17} strokeWidth={2} className="nav-icon" aria-hidden="true" />
                      <span className="nav-label">{item.label}</span>
                      {(item.id === "overdue" || item.id === "gone" || item.id === "nophoto") && overdueCount?.[item.id] ? (
                        <span className="nav-count" aria-label={`${overdueCount[item.id]} تلميذ`}>
                          {overdueCount[item.id] > 99 ? "99+" : overdueCount[item.id]}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </details>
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
  const monthHref = useMonthHref();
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
        <Plus size={16} /> <span className="ops-label">{m.ops.new}</span>
      </button>
      {open ? (
        <div className="ops-panel">
          <Link href={monthHref("/eleves/nouveau")} onClick={() => setOpen(false)}>{m.ops.enroll}</Link>
          <Link href={monthHref("/paiements?nouveau=1")} onClick={() => setOpen(false)}>{m.ops.collect}</Link>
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
  const router = useRouter();
  const monthHref = useMonthHref();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);
  const m = useMemo(() => getMessages(locale), [locale]);
  const crumbs = useMemo(() => crumbsFor(pendingHref ?? pathname, profile.role, m), [pendingHref, pathname, profile.role, m]);
  const [drawer, setDrawer] = useState(false);
  const staff = isStaff(profile.role);
  const canSeeOverdue = profile.role !== "absences";
  const overdueCount = useOverdueCount(canSeeOverdue, pathname);
  const parent = [...crumbs].reverse().find((crumb, index) => index > 0 && crumb.href);

  const paletteLinks = useMemo(
    () => [
      ...visibleSections(profile.role, m).flatMap((section) => section.items.map((item) => ({ href: item.href, label: item.label }))),
      ...(staff
        ? [
            { href: "/eleves/nouveau", label: m.ops.enroll },
            { href: "/paiements?nouveau=1", label: m.ops.collect },
          ]
        : []),
    ],
    [profile.role, m, staff],
  );

  function goBack() {
    if (!parent?.href) return;
    if (window.history.length > 1) router.back();
    else router.push(parent.href);
  }

  const mobile = profile.role === "absences"
    ? [{ key: "absences", href: "/absences", label: m.nav.absences, icon: CalendarX }]
    : staff
    ? [
        { key: "home", href: "/", label: m.nav.home, icon: Home },
        { key: "search", label: m.nav.searchShort, icon: Search, action: openCommandPalette },
        { key: "collect", href: "/paiements?nouveau=1", label: m.nav.collectShort, icon: Banknote },
        { key: "enroll", href: "/eleves/nouveau", label: m.nav.enrollShort, icon: UserPlus },
      ]
    : [
        { key: "home", href: "/", label: m.nav.home, icon: Home },
        { key: "overdue", href: "/retards", label: m.nav.overdue, icon: AlertCircle },
        { key: "salaries", href: "/professeurs", label: m.nav.salaries, icon: GraduationCap },
      ];

  return (
    <div className="app-shell">
      <MotionEffects />
      {pendingHref ? <div className="nav-progress-bar" aria-hidden="true" /> : null}
      <aside className="sidebar">
        <SideNav
          profile={profile}
          pendingHref={pendingHref}
          onSelectHref={setPendingHref}
          overdueCount={overdueCount}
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
            <div className="topbar-left">
              {parent ? (
                <button type="button" className="back-btn" onClick={goBack} aria-label={m.nav.back} title={m.nav.back}>
                  <ArrowLeft size={16} className="flip-rtl" />
                </button>
              ) : null}
              <nav className="breadcrumb" aria-label={m.nav.breadcrumb}>
                {crumbs.map((crumb, index) => {
                  const last = index === crumbs.length - 1;
                  return (
                    <span key={`${crumb.label}-${index}`} className="bc-item">
                      {index > 0 ? <ChevronRight size={13} className="bc-sep flip-rtl" aria-hidden="true" /> : null}
                      {last ? (
                        <strong aria-current="page">{crumb.label}</strong>
                      ) : crumb.href ? (
                        <Link href={crumb.href} className="bc-link">{crumb.label}</Link>
                      ) : (
                        <span>{crumb.label}</span>
                      )}
                    </span>
                  );
                })}
              </nav>
            </div>
            <div className="topbar-actions">
              {staff ? (
                <CommandPalette
                  links={paletteLinks}
                  canSearchStudents={staff}
                  placeholder={m.nav.searchPlaceholder}
                  triggerLabel={m.nav.search}
                />
              ) : null}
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
                pendingHref={pendingHref}
                onSelectHref={setPendingHref}
                onNavigate={() => setDrawer(false)}
                overdueCount={overdueCount}
                m={m}
              />
            </nav>
          </div>
        ) : null}
        {children}
        <nav className="mobile-bar">
          {mobile.map((item) => {
            const Icon = item.icon;
            if ("action" in item && item.action) {
              return (
                <button key={item.key} type="button" className="mobile-link" onClick={item.action}>
                  <Icon size={18} />
                  <span>{item.label}</span>
                </button>
              );
            }
            const href = "href" in item && item.href ? item.href : "/";
            const effectivePath = pendingHref ?? pathname;
            const base = href.split("?")[0];
            const active = base === "/" ? effectivePath === "/" : effectivePath === base || effectivePath.startsWith(`${base}/`);
            return (
              <Link
                key={item.key}
                href={monthHref(href)}
                className={active ? "mobile-link active" : "mobile-link"}
                onClick={() => {
                  if (base !== pathname) setPendingHref(base);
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
