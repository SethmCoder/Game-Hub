import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcDir = path.join(root, "node_modules", "stockfish", "src");
const outDir = path.join(root, "public", "engines", "stockfish");

if (!fs.existsSync(srcDir)) {
  console.log("[copy-stockfish] stockfish package not installed yet, skipping.");
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
const files = fs.readdirSync(srcDir);

// Prefer lite single-threaded build (no SharedArrayBuffer / COOP-COEP needed on Vercel)
const jsCandidates = files.filter(
  (f) =>
    f.endsWith(".js") &&
    f.includes("single") &&
    !f.includes("asm")
);
jsCandidates.sort((a, b) => {
  const aLite = a.includes("lite") ? 0 : 1;
  const bLite = b.includes("lite") ? 0 : 1;
  return aLite - bLite;
});

const chosenJs = jsCandidates[0];
if (!chosenJs) {
  console.log("[copy-stockfish] No single-threaded stockfish JS found in", files);
  process.exit(0);
}

const base = chosenJs.replace(/\.js$/, "");
const matchingFiles = files.filter(
  (f) => f === chosenJs || (f.startsWith(base) && f.endsWith(".wasm"))
);

for (const file of matchingFiles) {
  const targetName = file === chosenJs ? "stockfish.js" : file;
  fs.copyFileSync(path.join(srcDir, file), path.join(outDir, targetName));
  console.log(`[copy-stockfish] Copied ${file} -> public/engines/stockfish/${targetName}`);
}

// Also copy exact original filename if WASM loader resolves relative to base name
if (chosenJs !== "stockfish.js") {
  fs.copyFileSync(path.join(srcDir, chosenJs), path.join(outDir, chosenJs));
  fs.writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify({ worker: `/engines/stockfish/${chosenJs}` }, null, 2)
  );
} else {
  fs.writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify({ worker: `/engines/stockfish/stockfish.js` }, null, 2)
  );
}
