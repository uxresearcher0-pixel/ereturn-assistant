import type { Metadata } from "next";
import { HomeView } from "@/components/app/home-view";
import { LANGS } from "@/lib/content";
import type { Lang } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}
export const metadata: Metadata = { title: "Home · e-Return Assistant" };

export default async function HomePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <HomeView lang={lang as Lang} />;
}
