// Copies the in-browser OCR engine (Tesseract) and its English + Bangla language data from node_modules into
// public/ocr, so the browser loads them from this site: no third-party CDN sees the user's documents or IP.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const out = "public/ocr";
mkdirSync(join(out, "core"), { recursive: true });
mkdirSync(join(out, "lang"), { recursive: true });
copyFileSync("node_modules/tesseract.js/dist/worker.min.js", join(out, "worker.min.js"));
for (const f of readdirSync("node_modules/tesseract.js-core")) {
  if (/-lstm\.(wasm\.js|js|wasm)$/.test(f)) copyFileSync(join("node_modules/tesseract.js-core", f), join(out, "core", f));
}
for (const l of ["eng", "ben"]) copyFileSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, join(out, "lang", `${l}.traineddata.gz`));
console.log("OCR assets copied to public/ocr");
