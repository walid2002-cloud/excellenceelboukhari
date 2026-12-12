import { requireRoles } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const { supabase } = await requireRoles(["admin", "secretary"]);
    const url = new URL(request.url);
    const raw = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
    if (raw.length < 2) return Response.json({ students: [] });

    const tokens = raw.split(/\s+/).filter(Boolean);
    const first = tokens[0].replace(/[%_,()]/g, "");
    if (!first) return Response.json({ students: [] });

    const { data, error } = await supabase
      .from("students")
      .select("id, first_name, last_name, parent_phone, level:levels(code, color)")
      .eq("status", "active")
      .or(`first_name.ilike.%${first}%,last_name.ilike.%${first}%,parent_phone.ilike.%${first}%`)
      .order("last_name")
      .limit(60);
    if (error) return Response.json({ students: [], error: error.message }, { status: 500 });

    const normalize = (value: string) =>
      value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const wanted = tokens.map(normalize);
    const students = (data ?? [])
      .filter((row) => {
        const level = row.level as unknown as { code: string } | null;
        const haystack = normalize(
          `${row.first_name} ${row.last_name} ${row.parent_phone ?? ""} ${level?.code ?? ""}`,
        );
        return wanted.every((token) => haystack.includes(token));
      })
      .slice(0, 20)
      .map((row) => {
        const level = row.level as unknown as { code: string; color: string } | null;
        return {
          id: row.id as string,
          firstName: row.first_name as string,
          lastName: row.last_name as string,
          parentPhone: (row.parent_phone as string | null) ?? null,
          levelCode: level?.code ?? "",
          levelColor: level?.color ?? "#524efd",
        };
      });
    return Response.json({ students });
  } catch {
    return Response.json({ students: [] }, { status: 401 });
  }
}
