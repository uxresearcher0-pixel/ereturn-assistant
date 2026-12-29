import type { Metadata } from "next";
import { FilesView } from "@/components/app/files-view";
import { LANGS } from "@/lib/content";
import type { Lang } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}
export const metadata: Metadata = { title: "Tax files · e-Return Assistant" };

export default async function FilesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <FilesView lang={lang as Lang} />;
}
