// Copies pdf.js's runtime files (worker, character maps, standard fonts, image decoders) into
// public/vendor/pdfjs-<version>/ so the PDF reader loads them from the site's own domain, always matching
// the installed library version. Runs after every `npm install`.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkgJson = require.resolve("pdfjs-dist/package.json");
const { version } = JSON.parse(readFileSync(pkgJson, "utf8"));
const root = dirname(pkgJson);
const out = `public/vendor/pdfjs-${version}`;

mkdirSync("public/vendor", { recursive: true });
for (const f of readdirSync("public/vendor")) {
  if (/^pdf(js-|\.worker-)/.test(f) && join("public/vendor", f) !== join(out)) rmSync(join("public/vendor", f), { recursive: true, force: true });
}
mkdirSync(out, { recursive: true });
cpSync(join(root, "build/pdf.worker.min.mjs"), join(out, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
  if (!existsSync(join(root, dir))) continue;
  // The scripting engine (quickjs) is never used: the reader runs with PDF scripts turned off.
  cpSync(join(root, dir), join(out, dir), { recursive: true, filter: (p) => !/quickjs/.test(p) });
}
console.log(`pdf.js ${version} → ${out}/`);
