import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CentreSwitch } from "@/components/centre-switch";
import { ExitButton } from "@/components/exit-button";
import { logout } from "@/lib/actions";

export function ChoufHeader({ title, back }: { title: string; back: string | null }) {
  return (
    <>
      <header className="ch-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-dark.png" alt="Excellence Elboukhari" className="ch-logo" width={150} height={150} />
        <h1>{title}</h1>
        <div className="ct-tools">
          {back ? <Link href={back} className="ch-back"><ArrowRight size={20} aria-hidden="true" /> رجع</Link> : null}
          <ExitButton action={logout} />
        </div>
      </header>
      <CentreSwitch current="centres" />
    </>
  );
}
