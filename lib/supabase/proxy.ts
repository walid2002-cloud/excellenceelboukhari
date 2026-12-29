import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/supabase/env";
import { homeFor, type Role } from "@/lib/roles";

const OPEN = ["/login", "/setup"];

const profileCache = new Map<string, { role: Role; active: boolean; expiresAt: number }>();
const PROFILE_TTL_MS = 45_000;

function copySession(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie);
  });
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = from.headers.get(header);
    if (value) to.headers.set(header, value);
  }
  return to;
}

function allowed(role: Role, pathname: string): boolean {
  if (role === "kiosk") {
    return pathname === "/espace-eleves" || pathname.startsWith("/espace-eleves/");
  }
  if (pathname.startsWith("/espace-eleves")) {
    return role === "admin";
  }
  // Compte « voir seulement » en darija : une seule page, ses PDF et ses photos, rien d'autre.
  if (role === "viewer") {
    return pathname === "/chouf" || pathname === "/chouf/wijdane" || pathname === "/chouf/centres" || pathname.startsWith("/chouf/centre/") || pathname.startsWith("/chouf/pdf/") || pathname.startsWith("/chouf/photo/");
  }
  if (pathname.startsWith("/chouf")) {
    return role === "admin";
  }
  if (role === "absences") {
    return pathname.startsWith("/absences");
  }
  if (pathname.startsWith("/profs")) {
    return role === "admin" || role === "secretary";
  }
  if (
    pathname.startsWith("/equipe") ||
    pathname.startsWith("/parametres") ||
    pathname.startsWith("/tarifs") ||
    pathname.startsWith("/enseignants")
  ) {
    return role === "admin";
  }
  if (
    pathname.startsWith("/professeurs") ||
    pathname.startsWith("/bilans") ||
    pathname.startsWith("/caisse") ||
    pathname.startsWith("/charges")
  ) {
    return role === "admin" || role === "associate";
  }
  if (
    pathname.startsWith("/eleves") ||
    pathname.startsWith("/groupes") ||
    pathname.startsWith("/paiements")
  ) {
    return role === "admin" || role === "secretary";
  }
  return true;
}

export async function updateSession(request: NextRequest) {
  // Comptes des autres centres : aucune session Supabase. La page vérifie elle-même son cookie signé.
  const { pathname: path } = request.nextUrl;
  if (path === "/centre" || path.startsWith("/centre/")) return NextResponse.next({ request });
  const env = publicEnv();
  if (!env) {
    if (OPEN.some((path) => request.nextUrl.pathname.startsWith(path))) {
      return NextResponse.next({ request });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  let supabaseResponse = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        Object.entries(headers ?? {}).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value);
        });
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const pathname = request.nextUrl.pathname;
  const isOpen = OPEN.some((path) => pathname.startsWith(path));

  if (!userId && !isOpen && !pathname.startsWith("/api")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return copySession(supabaseResponse, NextResponse.redirect(url));
  }

  if (userId && !pathname.startsWith("/api")) {
    const cached = profileCache.get(userId);
    let profile: { role: Role; active: boolean } | null = null;
    if (cached && cached.expiresAt > Date.now()) {
      profile = { role: cached.role, active: cached.active };
    } else {
      const { data: row } = await supabase
        .from("profiles")
        .select("role, active")
        .eq("id", userId)
        .maybeSingle();
      if (row) {
        profile = { role: row.role as Role, active: Boolean(row.active) };
        profileCache.set(userId, { ...profile, expiresAt: Date.now() + PROFILE_TTL_MS });
      }
    }

    if (!profile?.active) {
      if (!isOpen) {
        const url = request.nextUrl.clone();
        url.pathname = "/login";
        url.searchParams.set("erreur", "acces");
        return copySession(supabaseResponse, NextResponse.redirect(url));
      }
    } else if (isOpen) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return copySession(supabaseResponse, NextResponse.redirect(url));
    } else if (!allowed(profile.role as Role, pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = homeFor(profile.role);
      url.search = "";
      return copySession(supabaseResponse, NextResponse.redirect(url));
    }
  }

  return supabaseResponse;
}
