/*
 * Reads each book's own colours off its cover into lib/mock-api/seeds/coverColours.ts.
 *
 * A book whose design names no colours takes them from its cover: the case's from the cover's spine side, the
 * endpapers' and the theme's from what fills most of it (components/three/imageTools.ts, `coverColours`). Read in
 * the browser on every visit, they depended on how the picture reached it: the fullest of a few coarse colour bins
 * is tipped where two run close, so of 71 covers two gave their books another colour as AVIF, five others as
 * WebP and three at the smaller size a weak device asks for. That kept the row's small covers in the store's own
 * format (JPEG, PNG): about 0.9 MB more to download on a first visit. Read here instead, once, they are data: the
 * stand-in backend serves them with the book's design (`coverColors`), every browser draws the same book, and the
 * covers travel as AVIF. A real backend would read them where a cover is uploaded.
 *
 * They are read as the scene read them until now: off the small cover as the site's image optimizer serves it in
 * the store's format, at a laptop's size, by the site's own code (imageTools.ts with its types stripped), in a
 * browser's canvas. So the site has to be running, and the colours are that browser's: use Chrome, as before.
 * Which pictures are the covers is the stand-in backend's own reading of the store (woo/normalize.ts, likewise).
 *
 * A book is listed with its cover's address. A new cover has no colours here (the browser reads them itself, as it
 * does for a new book) until this is run again: after books are added or covers change.
 *
 *   node scripts/bake-cover-colours.mjs [site]            site: where the site runs (default http://localhost:3000);
 *                                                         prints an address: open it in a browser
 *   CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe" node scripts/bake-cover-colours.mjs [site]
 *                                                         opens it itself, headless
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "lib", "mock-api", "seeds", "coverColours.ts");
const site = (process.argv[2] ?? "http://localhost:3000").replace(/\/+$/, "");

/** The store's books, as lib/mock-api/source.ts lists them. */
const STORE = "https://sanhobooks.com";
const LIST = "/wp-json/wc/store/v1/products?per_page=100&orderby=date&order=desc";
/** The small cover's size on a laptop (components/three/quality.ts: the high tier's `coverSmall`). */
const WIDTH = 360;

/** One of the site's modules as a browser (or Node) loads it: its types stripped. It may import nothing but types. */
const ts = createRequire(import.meta.url)("typescript");
function plain(file) {
  const source = readFileSync(join(root, file), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  if (/^\s*import\s/m.test(outputText)) throw new Error(`${file} now imports another module: this script loads it on its own.`);
  return outputText;
}

async function storeJson(path) {
  const res = await fetch(STORE + path, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`sanhobooks.com responded ${res.status} for ${path}`);
  return { data: await res.json(), pages: Number(res.headers.get("x-wp-totalpages") ?? 1) };
}

/** Every single book's id, title and small cover, oldest first. */
async function listCovers() {
  const { isSingleBook, normalizeProduct } = await import(
    `data:text/javascript;base64,${Buffer.from(plain("lib/mock-api/woo/normalize.ts")).toString("base64")}`
  );
  const first = await storeJson(`${LIST}&page=1`);
  const raws = [...first.data];
  // (One page at a time: the store limits how often it is read.)
  for (let page = 2; page <= Math.min(first.pages, 10); page++) raws.push(...(await storeJson(`${LIST}&page=${page}`)).data);
  return raws
    .filter(isSingleBook)
    .map(normalizeProduct)
    .map((b) => ({ id: b.id, title: b.title.replace(/\s+/g, " "), cover: b.cover.sm }))
    .sort((a, z) => a.id - z.id);
}

const page = (books) => /* html */ `<!doctype html>
<meta charset="utf-8">
<title>Reading the covers' colours</title>
<pre id="log">Reading…</pre>
<script type="module">
const log = document.getElementById("log");
try {
  // (imageTools.ts reads where the API's pictures are from the environment, as next.config.ts does.)
  globalThis.process = { env: ${JSON.stringify({ NEXT_PUBLIC_IMAGE_SOURCES: process.env.NEXT_PUBLIC_IMAGE_SOURCES })} };
  const { coverColours, freePicture, loadImage, scanCover, sized } = await import("/imageTools.js");
  const books = ${JSON.stringify(books)};
  const hex = ({ r, g, b }) => "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  const read = [];
  const failed = [];
  for (const book of books) {
    try {
      // As the scene loads it (this script's server asks the site for it in the store's format, whatever is accepted here).
      const img = await loadImage(sized(book.cover, ${WIDTH}));
      try {
        const { edge, main } = coverColours(scanCover(img));
        read.push({ ...book, edge: hex(edge), main: hex(main) });
      } finally {
        freePicture(img);
      }
    } catch (e) {
      failed.push({ ...book, error: String(e && e.message ? e.message : e) });
    }
    log.textContent = "Read " + read.length + " of " + books.length + (failed.length ? ", " + failed.length + " failed" : "") + "…";
  }
  await fetch("/done", { method: "POST", body: JSON.stringify({ read, failed, browser: navigator.userAgent }) });
  log.textContent += "\\nDone: the file is written.";
} catch (e) {
  log.textContent += "\\nFailed: " + (e && e.stack ? e.stack : e);
  await fetch("/done", { method: "POST", body: JSON.stringify({ error: String(e && e.stack ? e.stack : e) }) });
}
</script>`;

/** What the file holds now, by book. */
function previous() {
  const entries = new Map();
  if (!existsSync(out)) return entries;
  const entry = /^ {2}(\d+): \{\n(?: {4}\/\/.*\n)? {4}cover: "([^"]+)",\n {4}edge: "(#[0-9a-f]{6})",\n {4}main: "(#[0-9a-f]{6})",\n/gm;
  for (const [, id, cover, edge, main] of readFileSync(out, "utf8").replace(/\r\n/g, "\n").matchAll(entry))
    entries.set(Number(id), { cover, edge, main });
  return entries;
}

let browser = null;
let profile = null;
let server = null;

function finish(result) {
  browser?.kill();
  server.close();
  if (profile) setTimeout(() => rmSync(profile, { recursive: true, force: true, maxRetries: 5 }), 500).unref?.();
  if (result.error) {
    console.error(result.error);
    process.exitCode = 1;
    return;
  }
  const { read, failed, browser: agent } = result;
  for (const f of failed) console.error(`  not read: ${f.id} ${f.title} (${f.error})`);
  if (failed.length) process.exitCode = 1;
  if (!read.length) {
    console.error(`No cover could be read: is the site running at ${site}? Nothing was written.`);
    return;
  }
  const before = previous();
  const lines = [
    "/*",
    " * The colours read off each book's cover: `edge` along its spine side, `main` what fills most of it (`coverColours`",
    " * in components/three/imageTools.ts). Made by scripts/bake-cover-colours.mjs (see there for how they are read, and",
    " * why here and not in the browser): do not edit by hand. Bake it again after books are added or covers change.",
    " *",
    " * By WooCommerce product id, as designs.ts. `cover` is the picture they were read off, the book's small cover:",
    " * they hold for that picture only.",
    " */",
    'import type { Hex } from "@/lib/api/contracts";',
    "",
    "export const COVER_COLOURS: Record<number, { cover: string; edge: Hex; main: Hex }> = {",
    ...read.flatMap((b) => [
      `  ${b.id}: {`,
      `    // ${b.title}`,
      `    cover: ${JSON.stringify(b.cover)},`,
      `    edge: ${JSON.stringify(b.edge)},`,
      `    main: ${JSON.stringify(b.main)},`,
      "  },",
    ]),
    "};",
    "",
  ];
  writeFileSync(out, lines.join("\n"));

  const now = new Set(read.map((b) => b.id));
  const fresh = read.filter((b) => !before.has(b.id));
  const recovered = read.filter((b) => before.has(b.id) && before.get(b.id).cover !== b.cover);
  const reread = read.filter((b) => {
    const was = before.get(b.id);
    return was && was.cover === b.cover && (was.edge !== b.edge || was.main !== b.main);
  });
  const gone = [...before.keys()].filter((id) => !now.has(id) && !failed.some((f) => f.id === id));
  console.log(`Wrote ${out}: ${read.length} covers (${agent}).`);
  if (before.size) {
    console.log(`  ${fresh.length} new, ${recovered.length} with a new cover, ${gone.length} no longer in the store.`);
    // The same picture read differently: another browser, or the optimizer encodes it another way now.
    for (const b of reread) {
      const was = before.get(b.id);
      console.log(`  read differently: ${b.id} ${b.title}: edge ${was.edge} → ${b.edge}, main ${was.main} → ${b.main}`);
    }
  }
}

// (Asked first, so that a site that isn't running says so here and not as seventy failures.)
await fetch(`${site}/`, { method: "HEAD", signal: AbortSignal.timeout(30_000) }).catch(() => {
  console.error(`The site isn't answering at ${site}: start it (npm run dev), or give its address.`);
  process.exit(1);
});
const books = await listCovers();
const covers = new Set(books.map((b) => b.cover));
const imageTools = plain("components/three/imageTools.ts");

server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "POST" && url.pathname === "/done") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.end("ok");
      finish(JSON.parse(body));
    });
    return;
  }
  if (url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page(books));
    return;
  }
  if (url.pathname === "/imageTools.js") {
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }).end(imageTools);
    return;
  }
  // A cover, from the site's optimizer — in the store's format (a request that says it accepts anything gets that).
  if (url.pathname === "/_next/image" && covers.has(url.searchParams.get("url") ?? "")) {
    try {
      const from = await fetch(`${site}${url.pathname}${url.search}`, { headers: { Accept: "*/*" }, signal: AbortSignal.timeout(60_000) });
      res.writeHead(from.status, { "Content-Type": from.headers.get("content-type") ?? "application/octet-stream" });
      res.end(Buffer.from(await from.arrayBuffer()));
    } catch (e) {
      res.writeHead(502).end(String(e));
    }
    return;
  }
  res.writeHead(404).end();
});

server.listen(0, "127.0.0.1", () => {
  const address = `http://127.0.0.1:${server.address().port}/`;
  const chrome = process.env.CHROME;
  if (!chrome) {
    console.log(`${books.length} covers to read. Open ${address} in a browser (it writes the file and this stops).`);
    return;
  }
  profile = mkdtempSync(join(tmpdir(), "bake-cover-colours-"));
  browser = spawn(chrome, ["--headless=new", "--no-first-run", `--user-data-dir=${profile}`, address], { stdio: "ignore" });
});
