import "server-only";

import { createClient } from "@supabase/supabase-js";
import { publicEnv, serviceKey } from "@/lib/supabase/env";

export function createAdminClient() {
  const env = publicEnv();
  const key = serviceKey();
  if (!env || !key) throw new Error("La clé secrète Supabase est absente.");
  return createClient(env.url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
