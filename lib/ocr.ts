"use client";
import type { OcrLine, OcrWord } from "./ocr-suggest";

export type OcrPage = { url: string; width: number; height: number; words: OcrWord[] };
export type OcrResult = { pages: OcrPage[]; lines: OcrLine[]; method: "text" | "ocr"; confidence: number };

const MAX_PAGES = 4;
const MAX_SIDE = 2000;

/** Groups positioned words into reading-order lines. */
function toLines(words: OcrWord[], page: number): OcrLine[] {
  const sorted = [...words].sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2 || a.x0 - b.x0);
  const lines: OcrWord[][] = [];
  for (const w of sorted) {
    const mid = (w.y0 + w.y1) / 2;
    const last = lines[lines.length - 1];
    const ref = last?.[0];
    if (ref && Math.abs(mid - (ref.y0 + ref.y1) / 2) < Math.max(4, (ref.y1 - ref.y0) * 0.6)) last.push(w);
    else lines.push([w]);
  }
  return lines.map((ws) => {
    ws.sort((a, b) => a.x0 - b.x0);
    return { text: ws.map((w) => w.text).join(" "), words: ws, page };
  });
}

let workerP: Promise<import("tesseract.js").Worker> | null = null;
/** One Tesseract worker per tab, loaded from this site (public/ocr), English + Bangla. */
function worker(onProgress?: (p: number) => void) {
  workerP ??= import("tesseract.js").then(({ createWorker }) =>
    createWorker(["eng", "ben"], 1, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr/core",
      langPath: "/ocr/lang",
      gzip: true,
      logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") progressCb?.(m.progress); },
    })
  );
  progressCb = onProgress;
  return workerP;
}
let progressCb: ((p: number) => void) | undefined;

async function ocrCanvas(canvas: HTMLCanvasElement, page: number, onProgress?: (p: number) => void) {
  const w = await worker(onProgress);
  const { data } = await w.recognize(canvas, {}, { blocks: true });
  const words: OcrWord[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const x of l.words) {
    if (x.text.trim()) words.push({ text: x.text.trim(), x0: x.bbox.x0, y0: x.bbox.y0, x1: x.bbox.x1, y1: x.bbox.y1, conf: x.confidence });
  }
  return { words, lines: toLines(words, page), conf: data.confidence };
}

function canvasFor(w: number, h: number) {
  const c = document.createElement("canvas");
  const s = Math.min(1, MAX_SIDE / Math.max(w, h));
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  return { c, s };
}

/**
 * Reads a document in this browser. A PDF with real text is read directly (exact); scans and photos go through
 * OCR (Tesseract, English + Bangla). Nothing leaves the browser.
 */
export async function readDocument(blob: Blob, type: string, onProgress?: (p: number) => void): Promise<OcrResult> {
  const pages: OcrPage[] = [];
  const lines: OcrLine[] = [];
  if (type === "application/pdf") {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer(), disableFontFace: false }).promise;
    let method: "text" | "ocr" = "text";
    let conf = 100;
    try {
      for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
        const page = await doc.getPage(p);
        const base = page.getViewport({ scale: 1 });
        const { c } = canvasFor(base.width * 2, base.height * 2);
        const vp = page.getViewport({ scale: c.width / base.width });
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
        const tc = await page.getTextContent();
        let words: OcrWord[] = [];
        for (const it of tc.items) {
          if (!("str" in it) || !it.str.trim()) continue;
          const t = pdfjs.Util.transform(vp.transform, it.transform);
          const h = Math.hypot(t[2], t[3]);
          words.push({ text: it.str.trim(), x0: t[4], y0: t[5] - h, x1: t[4] + it.width * vp.scale, y1: t[5] + h * 0.2, conf: 100 });
        }
        let pl = toLines(words, p);
        if (!words.length) {
          method = "ocr";
          const r = await ocrCanvas(c, p, onProgress);
          words = r.words;
          pl = r.lines;
          conf = Math.min(conf, r.conf);
        }
        pages.push({ url: c.toDataURL("image/jpeg", 0.85), width: c.width, height: c.height, words });
        lines.push(...pl);
        page.cleanup();
      }
    } finally {
      await doc.destroy();
    }
    return { pages, lines, method, confidence: conf };
  }
  const bmp = await createImageBitmap(blob);
  const { c } = canvasFor(bmp.width, bmp.height);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const r = await ocrCanvas(c, 1, onProgress);
  pages.push({ url: c.toDataURL("image/jpeg", 0.85), width: c.width, height: c.height, words: r.words });
  return { pages, lines: r.lines, method: "ocr", confidence: r.conf };
}
