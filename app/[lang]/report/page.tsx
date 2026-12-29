import type { Metadata } from "next";
import { ReportView } from "@/components/app/report-view";
import { LANGS } from "@/lib/content";
import type { Lang } from "@/lib/types";

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}
export const metadata: Metadata = { title: "Full return · e-Return Assistant" };

export default async function ReportPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <ReportView lang={lang as Lang} />;
}
