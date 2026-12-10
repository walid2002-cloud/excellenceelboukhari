import { redirect } from "next/navigation";

/** Les groupes se consultent depuis Élèves : classes → élèves. */
export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ nouveau?: string; niveau?: string; matiere?: string }>;
}) {
  const params = await searchParams;
  if (params.nouveau === "1") {
    const query = new URLSearchParams({ nouveau: "1" });
    if (params.niveau) query.set("niveau", params.niveau);
    if (params.matiere) query.set("matiere", params.matiere);
    redirect(`/eleves/classes?${query.toString()}`);
  }
  redirect("/eleves");
}
