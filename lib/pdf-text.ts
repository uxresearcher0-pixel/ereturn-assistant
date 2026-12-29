"use client";
import { linesOf, type Line, type TextItem } from "./nbr-import";

/** Extracts positioned text from a PDF, page by page, entirely in this browser (pdf.js). */
export async function pdfLines(data: ArrayBuffer): Promise<Line[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data, disableFontFace: true }).promise;
  const lines: Line[] = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, 40); p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items: TextItem[] = [];
      for (const it of tc.items) {
        if (!("str" in it)) continue;
        items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || it.height || 10 });
      }
      lines.push(...linesOf(items, p));
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return lines;
}
