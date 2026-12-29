import { redirect } from "next/navigation";

/** Ancienne adresse : « وجدان أكاديمي » est maintenant un centre comme les autres. */
export default function WijdanePage() {
  redirect("/chouf/centres");
}
