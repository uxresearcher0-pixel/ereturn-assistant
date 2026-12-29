import { jsPDF } from "jspdf";
import { autoTable, type RowInput } from "jspdf-autotable";
import type { Cell, Doc } from "./report";

/** Built-in PDF fonts cover Latin text only; swap the few symbols they lack. */
const clean = (s: string) =>
  s.replace(/৳\s?/g, "Tk ").replace(/−/g, "-").replace(/[›]/g, ">").replace(/…/g, "...").replace(/[^\x20-\x7E\u00A0-\u00FF·–—‘’“”•]/g, "");

const norm = (c: Cell) => (typeof c === "string" ? { t: c } : c);
const M = 40;

export function toPdf(doc: Doc): Blob {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const inner = W - 2 * M;
  let y = M;
  const room = (h: number) => {
    if (y + h > H - M - 30) {
      pdf.addPage();
      y = M;
    }
  };
  const text = (t: string, o: { size?: number; bold?: boolean; italic?: boolean; align?: "left" | "center" | "right" } = {}) => {
    pdf.setFont("helvetica", o.bold && o.italic ? "bolditalic" : o.bold ? "bold" : o.italic ? "italic" : "normal");
    pdf.setFontSize(o.size ?? 10);
    const lines = pdf.splitTextToSize(clean(t), inner) as string[];
    const lh = (o.size ?? 10) * 1.35;
    room(lines.length * lh);
    const x = o.align === "center" ? W / 2 : o.align === "right" ? W - M : M;
    pdf.text(lines, x, y + (o.size ?? 10), { align: o.align ?? "left" });
    y += lines.length * lh + 4;
  };
  const cellOf = (c: Cell) => {
    const x = norm(c);
    return {
      content: clean(x.t),
      colSpan: x.span,
      styles: { halign: x.r ? ("right" as const) : ("left" as const), fontStyle: x.b ? ("bold" as const) : ("normal" as const), cellPadding: { top: 4, bottom: 4, right: 5, left: 5 + (x.i ?? 0) * 12 } },
    };
  };

  for (const b of doc.blocks) {
    switch (b.k) {
      case "h":
        room(60);
        if (b.tag) text(b.tag, { bold: true, align: "right" });
        text(b.t, { size: 13, bold: true, align: b.center ? "center" : "left" });
        if (b.sub) text(b.sub, { align: b.center ? "center" : "left" });
        y += 4;
        break;
      case "p":
        text(b.t, { bold: b.b, italic: b.i, align: b.center ? "center" : b.right ? "right" : "left" });
        break;
      case "kv":
        autoTable(pdf, {
          startY: y,
          margin: { left: M, right: M },
          theme: "plain",
          styles: { font: "helvetica", fontSize: 10, textColor: 20, cellPadding: 3 },
          columnStyles: { 0: { cellWidth: inner * 0.45 }, 1: { fontStyle: "bold" } },
          body: b.rows.map(([k, v]) => [clean(k), clean(v)]),
        });
        y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
        break;
      case "table": {
        if (b.caption) text(b.caption, { bold: true, align: "center" });
        autoTable(pdf, {
          startY: y,
          margin: { left: M, right: M, bottom: M + 30 },
          theme: "grid",
          styles: { font: "helvetica", fontSize: 9, textColor: 20, lineColor: 140, lineWidth: 0.5, overflow: "linebreak" },
          headStyles: { fillColor: 241, textColor: 20, fontStyle: "bold" },
          columnStyles: Object.fromEntries(b.widths.map((w, i) => [i, { cellWidth: (inner * w) / 100 }])),
          head: b.head ? [b.head.map(cellOf)] : undefined,
          body: b.rows.map((r) => r.map(cellOf)) as RowInput[],
        });
        y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
        break;
      }
      case "sign":
        room(90);
        y += 16;
        text("Place:");
        text(`Date: ${b.date}`);
        y += 10;
        text(b.name || " ", { align: "right" });
        text("..........................................", { align: "right" });
        text("Signature (name in block letters)", { align: "right" });
        break;
      case "break":
        pdf.addPage();
        y = M;
        break;
    }
  }

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(7.5);
    pdf.setTextColor(90);
    pdf.text(pdf.splitTextToSize(clean(doc.note), inner - 50) as string[], M, H - M + 4);
    pdf.text(`${i} / ${pages}`, W - M, H - M + 4, { align: "right" });
    pdf.setTextColor(0);
  }
  pdf.setProperties({ title: clean(doc.title), creator: "e-Return Assistant" });
  return pdf.output("blob");
}
