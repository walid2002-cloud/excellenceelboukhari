import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/supabase/env";

export async function createClient() {
  const env = publicEnv();
  if (!env) throw new Error("Supabase n'est pas configuré.");
  const cookieStore = await cookies();
  return createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Un Server Component ne peut pas écrire les cookies.
          // Le proxy se charge de rafraîchir la session.
        }
      },
    },
  });
}
