import {
  AlignmentType, BorderStyle, Document, Footer, PageBreak, PageNumber, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType,
} from "docx";
import type { Cell, Doc } from "./report";

const FONT = { ascii: "Calibri", hAnsi: "Calibri", cs: "Nirmala UI", eastAsia: "Calibri" };
const line = { style: BorderStyle.SINGLE, size: 4, color: "8C8C8C" };
const borders = { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };

const norm = (c: Cell) => (typeof c === "string" ? { t: c } : c);
const run = (t: string, o: { b?: boolean; i?: boolean; size?: number } = {}) => new TextRun({ text: t, bold: o.b, italics: o.i, size: o.size ?? 20, font: FONT });

function cell(c: Cell, width: number, head = false) {
  const x = norm(c);
  return new TableCell({
    width: { size: width, type: WidthType.PERCENTAGE },
    columnSpan: x.span,
    shading: head ? { fill: "F1F1F1" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: x.r ? AlignmentType.RIGHT : AlignmentType.LEFT,
        indent: x.i ? { left: 280 * x.i } : undefined,
        children: [run(x.t, { b: x.b || head })],
      }),
    ],
  });
}

export async function toDocx(doc: Doc): Promise<Blob> {
  const children: (Paragraph | Table)[] = [];
  for (const b of doc.blocks) {
    switch (b.k) {
      case "h":
        if (b.tag) children.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(b.tag, { b: true, size: 20 })] }));
        children.push(new Paragraph({ alignment: b.center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { before: 240, after: b.sub ? 40 : 160 }, children: [run(b.t, { b: true, size: 26 })] }));
        if (b.sub) children.push(new Paragraph({ alignment: b.center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: 160 }, children: [run(b.sub, { size: 20 })] }));
        break;
      case "p":
        children.push(new Paragraph({ alignment: b.center ? AlignmentType.CENTER : b.right ? AlignmentType.RIGHT : AlignmentType.LEFT, spacing: { after: 120 }, children: [run(b.t, { b: b.b, i: b.i })] }));
        break;
      case "kv":
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: noBorders,
            rows: b.rows.map(([k, v]) => new TableRow({ children: [cell(k, 45), cell({ t: v, b: true }, 55)] })),
          }),
          new Paragraph({ children: [] }),
        );
        break;
      case "table":
        if (b.caption) children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: 80 }, children: [run(b.caption, { b: true })] }));
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders,
            rows: [
              ...(b.head ? [new TableRow({ tableHeader: true, children: b.head.map((h, i) => cell(h, b.widths[i], true)) })] : []),
              ...b.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, norm(c).span ? 100 : b.widths[i])) })),
            ],
          }),
          new Paragraph({ children: [] }),
        );
        break;
      case "sign":
        children.push(
          new Paragraph({ spacing: { before: 360 }, children: [run("Place:")] }),
          new Paragraph({ children: [run(`Date: ${b.date}`)] }),
          new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 240 }, children: [run(b.name || " ")] }),
          new Paragraph({ alignment: AlignmentType.RIGHT, children: [run("……………………………………")] }),
          new Paragraph({ alignment: AlignmentType.RIGHT, children: [run("Signature (name in block letters)")] }),
        );
        break;
      case "break":
        children.push(new Paragraph({ children: [new PageBreak()] }));
        break;
    }
  }
  const document = new Document({
    title: doc.title,
    creator: "e-Return Assistant",
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({ children: [run(doc.note, { i: true, size: 16 })] }),
              new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES], size: 16, font: FONT })] }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return Packer.toBlob(document);
}
