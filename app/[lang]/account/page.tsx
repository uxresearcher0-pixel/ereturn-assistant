import type { Metadata } from "next";
import { AccountView } from "@/components/app/account-view";
import { LANGS } from "@/lib/content";
import type { Lang } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}
export const metadata: Metadata = { title: "Account and backups · e-Return Assistant" };

export default async function AccountPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <AccountView lang={lang as Lang} />;
}
