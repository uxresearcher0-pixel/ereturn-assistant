import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import "./globals.css";
import { GeistSans } from "geist/font/sans";
import { DraftProvider } from "@/lib/store";
import { VaultProvider } from "@/lib/vault";
import { ActiveFileProvider } from "@/lib/active-file";
import { CloudSync } from "@/components/app/cloud-sync";
import { LANGS } from "@/lib/content";
import type { Lang } from "@/lib/types";

export const metadata: Metadata = {
  title: "e-Return Assistant · Bangladesh NBR",
  description: "Prepare your Bangladesh income tax e-Return one question at a time, in Bangla or English, with a live preview of the NBR portal fields. Demo with synthetic data.",
  robots: { index: false },
};
export const viewport: Viewport = { themeColor: "#4F46E5" };

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export default async function LangLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!LANGS.includes(lang as Lang)) notFound();
  return (
    <html lang={lang} className={GeistSans.variable}>
      <body className="min-h-screen bg-page">
        <ActiveFileProvider>
          <DraftProvider>
            <VaultProvider>
              <CloudSync>{children}</CloudSync>
            </VaultProvider>
          </DraftProvider>
        </ActiveFileProvider>
      </body>
    </html>
  );
}
