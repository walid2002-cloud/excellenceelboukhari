import type { Metadata } from "next";
import localFont from "next/font/local";
import { localeDir } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import "./globals.css";
import "./theme-dark.css";

const poppins = localFont({
  src: [
    { path: "../assets/fonts/Poppins-Regular.ttf", weight: "400", style: "normal" },
    { path: "../assets/fonts/Poppins-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../assets/fonts/Poppins-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-poppins",
  display: "swap",
});

const tajawal = localFont({
  src: [
    { path: "../assets/fonts/Tajawal-Regular.ttf", weight: "400", style: "normal" },
    { path: "../assets/fonts/Tajawal-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-tajawal",
  display: "swap",
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Excellence Elboukhari", template: "%s · Excellence Elboukhari" },
  description: "Gestion des inscriptions, des encaissements et des parts professeurs.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const dir = localeDir(locale);
  return (
    <html lang={locale} dir={dir} data-theme="dark">
      <body className={`${poppins.variable} ${tajawal.variable} locale-${locale}`}>{children}</body>
    </html>
  );
}
