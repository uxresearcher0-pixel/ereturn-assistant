import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScreenView } from "@/components/app/screen-view";
import { LANGS, SCREEN_IDS, getScreen } from "@/lib/content";
import { STR } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

type P = { params: Promise<{ lang: string; screen: string }> };

export function generateStaticParams() {
  return LANGS.flatMap((lang) => SCREEN_IDS.map((screen) => ({ lang, screen })));
}
export const dynamicParams = false;

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { lang, screen } = await params;
  const s = getScreen(screen);
  if (!s) return {};
  const c = s[lang as Lang];
  return {
    title: `${c.n} · ${STR[lang as Lang].app}`,
    alternates: { languages: { en: `/en/${screen}`, bn: `/bn/${screen}` } },
  };
}

export default async function Page({ params }: P) {
  const { lang, screen } = await params;
  if (!LANGS.includes(lang as Lang) || !getScreen(screen)) notFound();
  return <ScreenView id={screen} lang={lang as Lang} />;
}
