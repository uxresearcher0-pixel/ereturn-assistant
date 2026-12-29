import type { Metadata } from "next";
import { ReviewView } from "@/components/app/review-view";
import { LANGS } from "@/lib/content";
import type { Lang } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}
// The link carries a decryption key in its #fragment: keep the page out of search results and referrers.
export const metadata: Metadata = { title: "Check your tax return draft · e-Return Assistant", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ReviewPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <ReviewView lang={lang as Lang} />;
}
