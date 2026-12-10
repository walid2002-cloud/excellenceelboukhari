import { redirect } from "next/navigation";

/** Ancien lien Groupes : tout passe par /eleves. */
export default async function ClassesRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ nouveau?: string }>;
}) {
  const params = await searchParams;
  redirect(params.nouveau === "1" ? "/eleves?nouveau=1" : "/eleves");
}
