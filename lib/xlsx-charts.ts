import JSZip from "jszip";

/*
 * ExcelJS can't write charts, so we add native Excel charts to the finished
 * file: one drawing part per sheet, one chart part per chart, plus the
 * relationships and content types that tie them together. Each series points
 * at cells in the workbook, so the charts follow the answers when they change,
 * and carries a cached copy of the values so every viewer can draw it at once.
 */

export type ChartSeries = { name: string; cats: string; vals: string; color?: string; cache?: { cats: string[]; vals: number[] } };
export type ChartSpec = {
  sheet: string;
  type: "doughnut" | "bar" | "line";
  title: string;
  /** 0-based top-left cell and size in columns and rows */
  anchor: { col: number; row: number; cols: number; rows: number };
  series: ChartSeries[];
};

const PALETTE = ["1E4D5C", "0D9488", "10B981", "D97706", "6366F1", "94A3B8", "132A3E", "F59E0B"];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL_DRAWING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing";
const REL_CHART = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart";

const fill = (hex: string) => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
const txt = (sz: number, bold = false, color = "475569") =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;

function strRef(f: string, cache?: string[]) {
  const c = cache ? `<c:strCache><c:ptCount val="${cache.length}"/>${cache.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join("")}</c:strCache>` : "";
  return `<c:strRef><c:f>${esc(f)}</c:f>${c}</c:strRef>`;
}
function numRef(f: string, cache?: number[]) {
  const c = cache ? `<c:numCache><c:formatCode>#,##0</c:formatCode><c:ptCount val="${cache.length}"/>${cache.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join("")}</c:numCache>` : "";
  return `<c:numRef><c:f>${esc(f)}</c:f>${c}</c:numRef>`;
}

function seriesXml(spec: ChartSpec, s: ChartSeries, i: number) {
  const color = s.color ?? PALETTE[i % PALETTE.length];
  const head = `<c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.name)}</c:v></c:tx>`;
  const cat = `<c:cat>${strRef(s.cats, s.cache?.cats)}</c:cat>`;
  const val = `<c:val>${numRef(s.vals, s.cache?.vals)}</c:val>`;
  if (spec.type === "doughnut") {
    const n = s.cache?.cats.length ?? 6;
    const pts = Array.from({ length: n }, (_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${fill(PALETTE[k % PALETTE.length])}<a:ln w="12700">${fill("FFFFFF")}</a:ln></c:spPr></c:dPt>`).join("");
    const lbls = `<c:dLbls><c:numFmt formatCode="0%" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txt(900, true, "FFFFFF")}<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls>`;
    return `<c:ser>${head}${pts}${lbls}${cat}${val}</c:ser>`;
  }
  if (spec.type === "bar") {
    const lbls = `<c:dLbls><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txt(900, true, "0F172A")}<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`;
    return `<c:ser>${head}<c:spPr>${fill(color)}</c:spPr><c:invertIfNegative val="0"/>${lbls}${cat}${val}</c:ser>`;
  }
  const marker = `<c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr>${fill(color)}<a:ln>${fill("FFFFFF")}</a:ln></c:spPr></c:marker>`;
  return `<c:ser>${head}<c:spPr><a:ln w="28575" cap="rnd">${fill(color)}<a:round/></a:ln></c:spPr>${marker}${cat}${val}<c:smooth val="0"/></c:ser>`;
}

const axes = () =>
  `<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln>${fill("CBD5E1")}</a:ln></c:spPr>${txt(900)}<c:crossAx val="5002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
  `<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln>${fill("E2E8F0")}</a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txt(900)}<c:crossAx val="5001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;

function chartXml(spec: ChartSpec) {
  const ser = spec.series.map((s, i) => seriesXml(spec, s, i)).join("");
  let plot: string;
  if (spec.type === "doughnut") plot = `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`;
  else if (spec.type === "bar") plot = `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}<c:gapWidth val="80"/><c:overlap val="-10"/><c:axId val="5001"/><c:axId val="5002"/></c:barChart>${axes()}`;
  else plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/><c:axId val="5001"/><c:axId val="5002"/></c:lineChart>${axes()}`;
  const title = `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="en-US" sz="1200" b="1">${fill("132A3E")}<a:latin typeface="Calibri"/></a:rPr><a:t>${esc(spec.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:roundedCorners val="0"/><c:chart>${title}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}<c:spPr><a:noFill/></c:spPr></c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/>${txt(900)}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr>${fill("FFFFFF")}<a:ln>${fill("E2E8F0")}</a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr></c:chartSpace>`;
}

function anchorXml(spec: ChartSpec, id: number, rid: string) {
  const { col, row, cols, rows } = spec.anchor;
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>76200</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>76200</xdr:rowOff></xdr:from><xdr:to><xdr:col>${col + cols}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row + rows}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id + 1}" name="${esc(spec.title)}" descr="${esc(spec.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
}

const rels = (items: { id: string; type: string; target: string }[]) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`).join("")}</Relationships>`;

/** Where the <drawing> element must go: before these, in schema order. */
const AFTER_DRAWING = ["<legacyDrawing", "<legacyDrawingHF", "<drawingHF", "<picture", "<oleObjects", "<controls", "<webPublishItems", "<tableParts", "<extLst", "</worksheet>"];

export async function addCharts(buf: ArrayBuffer, _order: string[], specs: ChartSpec[]): Promise<ArrayBuffer> {
  if (!specs.length) return buf;
  const zip = await JSZip.loadAsync(buf);
  const wbXml = await zip.file("xl/workbook.xml")!.async("string");
  const wbRels = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  const sheetFile = (name: string) => {
    const m = new RegExp(`<sheet [^>]*name="${esc(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*r:id="([^"]+)"`).exec(wbXml);
    if (!m) throw new Error(`sheet not found: ${name}`);
    const t = new RegExp(`<Relationship [^>]*Id="${m[1]}"[^>]*Target="([^"]+)"`).exec(wbRels) ?? new RegExp(`<Relationship [^>]*Target="([^"]+)"[^>]*Id="${m[1]}"`).exec(wbRels);
    if (!t) throw new Error(`sheet rel not found: ${name}`);
    return "xl/" + t[1].replace(/^\/?xl\//, "");
  };

  let types = await zip.file("[Content_Types].xml")!.async("string");
  const overrides: string[] = [];
  const bySheet = new Map<string, ChartSpec[]>();
  specs.forEach((s) => bySheet.set(s.sheet, [...(bySheet.get(s.sheet) ?? []), s]));

  let chartNo = 0, drawingNo = 0;
  for (const [sheet, list] of bySheet) {
    drawingNo += 1;
    const path = sheetFile(sheet);
    const anchors: string[] = [], drawRels: { id: string; type: string; target: string }[] = [];
    list.forEach((spec, i) => {
      chartNo += 1;
      zip.file(`xl/charts/chart${chartNo}.xml`, chartXml(spec));
      overrides.push(`<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
      drawRels.push({ id: `rId${i + 1}`, type: REL_CHART, target: `../charts/chart${chartNo}.xml` });
      anchors.push(anchorXml(spec, i + 1, `rId${i + 1}`));
    });
    zip.file(`xl/drawings/drawing${drawingNo}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS_A}">${anchors.join("")}</xdr:wsDr>`);
    zip.file(`xl/drawings/_rels/drawing${drawingNo}.xml.rels`, rels(drawRels));
    overrides.push(`<Override PartName="/xl/drawings/drawing${drawingNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);

    // Sheet relationship to the drawing
    const relPath = path.replace(/worksheets\/(sheet\d+\.xml)$/, "worksheets/_rels/$1.rels");
    const rid = "rIdChartDrawing1";
    const existing = zip.file(relPath);
    if (existing) {
      const x = await existing.async("string");
      zip.file(relPath, x.replace("</Relationships>", `<Relationship Id="${rid}" Type="${REL_DRAWING}" Target="../drawings/drawing${drawingNo}.xml"/></Relationships>`));
    } else zip.file(relPath, rels([{ id: rid, type: REL_DRAWING, target: `../drawings/drawing${drawingNo}.xml` }]));

    // <drawing> element in the sheet, in schema order
    let xml = await zip.file(path)!.async("string");
    if (!/xmlns:r=/.test(xml.slice(0, 600))) xml = xml.replace("<worksheet ", `<worksheet xmlns:r="${NS_R}" `);
    const at = Math.min(...AFTER_DRAWING.map((t) => xml.indexOf(t)).filter((i) => i >= 0));
    xml = xml.slice(0, at) + `<drawing r:id="${rid}"/>` + xml.slice(at);
    zip.file(path, xml);
  }
  types = types.replace("</Types>", `${overrides.join("")}</Types>`);
  zip.file("[Content_Types].xml", types);
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
