import { Leaves } from "@/components/chouf-motion";

export default function Loading() {
  return (
    <main className="ch-page ch-wait" dir="rtl" lang="ar-MA" aria-busy="true">
      <Leaves className="is-loop" />
      <p>كنحسبو الفلوس، تسنّا شوية…</p>
    </main>
  );
}
