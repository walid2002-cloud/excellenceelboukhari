"use client";

import { useState } from "react";

export function StudentTabs({
  profil,
  cours,
  paiements,
}: {
  profil: React.ReactNode;
  cours: React.ReactNode;
  paiements: React.ReactNode;
}) {
  const [tab, setTab] = useState<"profil" | "cours" | "paiements">("profil");
  return (
    <>
      <div className="tabs">
        <button type="button" className={tab === "profil" ? "tab active" : "tab"} onClick={() => setTab("profil")}>المعلومات</button>
        <button type="button" className={tab === "cours" ? "tab active" : "tab"} onClick={() => setTab("cours")}>المواد</button>
        <button type="button" className={tab === "paiements" ? "tab active" : "tab"} onClick={() => setTab("paiements")}>الخلاص</button>
      </div>
      <div className={tab === "profil" ? "panel active" : "panel"}>{profil}</div>
      <div className={tab === "cours" ? "panel active" : "panel"}>{cours}</div>
      <div className={tab === "paiements" ? "panel active" : "panel"}>{paiements}</div>
    </>
  );
}
