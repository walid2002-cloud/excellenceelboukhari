import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getLevelRevenueBreakdown } from "@/lib/data";
import { parseMonth } from "@/lib/dates";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Non connecté" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, active")
    .eq("id", userId)
    .maybeSingle();

  if (!profile?.active || !["admin", "secretary"].includes(profile.role)) {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const url = new URL(request.url);
  const month = parseMonth(url.searchParams.get("mois") ?? undefined);
  const breakdown = await getLevelRevenueBreakdown(supabase, id, month);

  return NextResponse.json(
    { month, breakdown },
    {
      headers: {
        "Cache-Control": "private, max-age=15",
      },
    },
  );
}
