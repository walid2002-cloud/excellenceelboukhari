import Link from "next/link";
import { GraduationCap, School } from "lucide-react";

/** Les deux centres de M. Elboukhari. */
export function CentreSwitch({ current }: { current: "excellence" | "wijdane" }) {
  return (
    <nav className="cs-switch" aria-label="ختار Centre">
      <Link href="/chouf" aria-current={current === "excellence" ? "page" : undefined}>
        <GraduationCap size={26} aria-hidden="true" /> <bdi>Excellence</bdi>
      </Link>
      <Link href="/chouf/wijdane" aria-current={current === "wijdane" ? "page" : undefined}>
        <School size={26} aria-hidden="true" /> وجدان أكاديمي
      </Link>
    </nav>
  );
}
