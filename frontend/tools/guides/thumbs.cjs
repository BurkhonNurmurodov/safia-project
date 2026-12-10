// The thumbnails «Materiallar» shows a guide by (2026-12-10): the guide's own
// first screen — its hero — photographed in every UI language and both themes,
// so the card shows the reader the page they are about to open, in their own
// language and theme. Written to src/guides/<slug>/thumbs/<lang>-<theme>.webp
// and picked up by `guides/index.js` (import.meta.glob) — nothing to register.
//
// Run after adding or changing a guide (needs Playwright with its Chromium):
//   node frontend/tools/guides/thumbs.cjs            every guide
//   node frontend/tools/guides/thumbs.cjs <slug> …    only these
//
// The guide is served from disk through a routed origin, its pictures by their
// own paths (`__GUIDE_IMG__` filled the way `guides/srcdoc.js` fills it), with
// the IMS's «lang» / «theme» in localStorage — what the guide reads before it
// paints. Not framed, so it shows its own logo, as a link preview would. The
// shot is 1024×576 (16:9, the lesson cards' frame), scaled in the page to
// 768×432 and encoded there as WebP — no image library needed.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../../src/guides");
const LANGS = ["uz", "uz_cyrl", "ru", "en"];
const THEMES = ["dark", "light"];
const VIEW = { width: 1152, height: 648 };
const OUT_W = 768;
const QUALITY = 0.8;
const ORIGIN = "http://guide.thumbs";
const TYPES = { ".html": "text/html", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

function guides(only) {
  const all = fs.readdirSync(ROOT).filter((d) => fs.existsSync(path.join(ROOT, d, "guide.html")));
  if (!only.length) return all;
  const unknown = only.filter((s) => !all.includes(s));
  if (unknown.length) throw new Error(`no such guide: ${unknown.join(", ")}`);
  return only;
}

function documentOf(slug) {
  const dir = path.join(ROOT, slug, "img");
  const img = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, `img/${f}`]));
  return fs.readFileSync(path.join(ROOT, slug, "guide.html"), "utf8")
    .replace("__GUIDE_IMG__", () => JSON.stringify(img));
}

async function shoot(browser, slug, lang, theme) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
  await ctx.addInitScript(([l, t]) => {
    try { localStorage.setItem("lang", l); localStorage.setItem("theme", t); } catch { /* none */ }
  }, [lang, theme]);
  // Only the guide's own folder is served; Google Fonts load from the web as
  // in the app (the guide falls back to its system fonts without them).
  await ctx.route(`${ORIGIN}/**`, (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, "");
    if (rel === `${slug}/guide.html`) {
      return route.fulfill({ status: 200, contentType: TYPES[".html"], body: documentOf(slug) });
    }
    const file = path.join(ROOT, rel);
    if (!file.startsWith(path.join(ROOT, slug) + path.sep) || !fs.existsSync(file)) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || "application/octet-stream",
      body: fs.readFileSync(file) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${ORIGIN}/${slug}/guide.html`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1800);   // the hero's entrance animations
  if (errors.length) throw new Error(`${slug} ${lang} ${theme}: ${errors.join("; ")}`);
  const png = await page.screenshot({ type: "png" });
  const b64 = await page.evaluate(async ([data, w, q]) => {
    const im = new Image();
    im.src = `data:image/png;base64,${data}`;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = w;
    c.height = Math.round((im.height * w) / im.width);
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/webp", q).split(",")[1];
  }, [png.toString("base64"), OUT_W, QUALITY]);
  await ctx.close();
  return Buffer.from(b64, "base64");
}

(async () => {
  const list = guides(process.argv.slice(2));
  const browser = await chromium.launch();
  try {
    for (const slug of list) {
      const out = path.join(ROOT, slug, "thumbs");
      fs.mkdirSync(out, { recursive: true });
      for (const lang of LANGS) {
        for (const theme of THEMES) {
          const buf = await shoot(browser, slug, lang, theme);
          const file = path.join(out, `${lang}-${theme}.webp`);
          fs.writeFileSync(file, buf);
          console.log(`${path.relative(process.cwd(), file)}  ${(buf.length / 1024).toFixed(1)} KB`);
        }
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e.message || e); process.exit(1); });
