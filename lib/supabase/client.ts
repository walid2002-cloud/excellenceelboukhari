"use client";

import { createBrowserClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/supabase/env";

export function createClient() {
  const env = publicEnv();
  if (!env) throw new Error("Supabase n'est pas configuré.");
  return createBrowserClient(env.url, env.key);
}
