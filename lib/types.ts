export type Lang = "en" | "bn";
export type RowState = "C" | "U" | "P" | "E";

export type OptionBlock = { k: "radio" | "checkbox"; o: string[] };
export type FieldSpec = { l: string; h?: string; v?: string; st?: string; pre?: boolean; full?: boolean; e?: string };
export type FieldsBlock = { k: "fields"; f: FieldSpec[] };
export type SelectBlock = { k: "select"; l: string; h?: string; v: string };
export type SummaryCard = { t: string; e?: boolean; r: [string, string, string?][]; n?: string; tint?: boolean };
export type SummaryBlock = { k: "summary"; c: SummaryCard[] };
export type TableBlock = { k: "table"; h: string[]; r: string[][] };
export type NoteBlock = { k: "note"; tone: "info" | "warn" | "error" | "success"; t?: string; d?: string; links?: string[] };
export type TextBlock = { k: "text"; t: string };
export type Block = OptionBlock | FieldsBlock | SelectBlock | SummaryBlock | TableBlock | NoteBlock | TextBlock;

export type PreviewGroup = { g: string; r: string[] };

export type ScreenContent = {
  id: string;
  n: string;
  step: number;
  sec: string;
  q?: [number, number];
  t: string;
  d?: string;
  b?: Block[];
  why?: string;
  back?: boolean;
  edit?: boolean;
  alt?: string;
  cta?: string;
  p?: PreviewGroup[];
  tot?: [string, string];
  validation?: { summaryTitle: string; summaryLink: string; fieldError: string; totalDone: string; totalPending: string };
};

export type Screen = { id: string; en: ScreenContent; bn: ScreenContent };
