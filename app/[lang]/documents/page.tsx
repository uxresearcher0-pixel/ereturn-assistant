import type { Metadata } from "next";
import { DocumentsView } from "@/components/app/documents-view";
import { LANGS } from "@/lib/content";
import type { Lang } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}
export const metadata: Metadata = { title: "Documents · e-Return Assistant" };

export default async function DocumentsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <DocumentsView lang={lang as Lang} />;
}
