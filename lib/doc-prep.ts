"use client";

export const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2400;

/** What the bytes really are (the file name and browser type can lie). */
export function sniff(b: Uint8Array): "application/pdf" | "image/png" | "image/jpeg" | null {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

export class PrepError extends Error {
  constructor(public code: "type" | "too_large" | "unreadable") {
    super(code);
  }
}

/**
 * Prepares a document for encryption: accepts only real PDF, JPG or PNG files. Photos are re-drawn on a
 * canvas, which drops hidden metadata (camera, GPS location) and scales very large photos down.
 */
export async function prepare(file: File): Promise<{ bytes: Uint8Array; type: string; name: string }> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const type = sniff(raw);
  if (!type) throw new PrepError("type");
  const name = file.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(-120) || "document";
  if (type === "application/pdf") {
    if (raw.length > MAX_BYTES) throw new PrepError("too_large");
    return { bytes: raw, type, name };
  }
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(new Blob([raw as BlobPart], { type }), { imageOrientation: "from-image" });
  } catch {
    throw new PrepError("unreadable");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.9));
  if (!blob) throw new PrepError("unreadable");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new PrepError("too_large");
  return { bytes, type, name };
}

/** Hand-off from the documents page to the importer, in memory only (never written to storage). */
let pending: File | null = null;
export const setPendingImport = (f: File | null) => (pending = f);
export const takePendingImport = () => {
  const f = pending;
  pending = null;
  return f;
};
