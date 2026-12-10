import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateArdManifest } from "../src/engine/ard.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

test("build artifacts: all 6 pages, 404, manifests, zero innerHTML, zero Web3Forms, exact CF RUM token", () => {
  const expectedFiles = [
    "index.html",
    "lighthouse-agentic-browsing/index.html",
    "robots-ai/index.html",
    "mcp-oauth/index.html",
    "agents-md/index.html",
    "ard/index.html",
    "404.html",
    ".well-known/ard.json",
    ".well-known/ai-catalog.json",
    "llms.txt",
    "robots.txt",
    "sitemap.xml",
    "assets/style.css",
    "assets/ui.js",
  ];
  for (const rel of expectedFiles) {
    assert.ok(fs.existsSync(path.join(DIST, rel)), `Missing built file: ${rel}`);
  }

  // Self-hosted ard.json must pass Lighthouse 1.0 conformance
  const selfArd = fs.readFileSync(path.join(DIST, ".well-known/ard.json"), "utf8");
  const ardRes = validateArdManifest(selfArd);
  assert.equal(ardRes.ok, true);
  assert.equal(ardRes.lighthouseScore, 1);

  // Security invariants in ui.js and built HTML
  const uiJs = fs.readFileSync(path.join(DIST, "assets/ui.js"), "utf8");
  assert.equal(/\binnerHTML\b|\bouterHTML\b|\bdocument\.write\b|\beval\s*\(/.test(uiJs), false, "ui.js must never use innerHTML/eval");

  const homeHtml = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
  assert.equal(/web3forms/i.test(homeHtml), false, "Web3Forms must be removed");
  assert.equal(/13b96c7f2f964f56900c42223dca5dac/.test(homeHtml), false, "Orphaned RUM token must be removed");
  assert.ok(homeHtml.includes("3c318f6b9bed451986597cd7ab741ce5"), "New Belgravia CF RUM token must be present");
  assert.equal(/fonts\.googleapis\.com/.test(homeHtml), false, "Zero external Google Fonts requests");

  // llms.txt passes Chrome Lighthouse llms-txt audit (H1 + Markdown link + >= 50 chars)
  const llms = fs.readFileSync(path.join(DIST, "llms.txt"), "utf8");
  assert.ok(llms.length >= 50);
  assert.match(llms, /^#\s+/m);
  assert.match(llms, /\[[^\]]+\]\(https:\/\/[^)]+\)/);
});

test("Task 5 RED->GREEN: zero inline styles, og:image/twitter/meta lengths, clean 404, a11y live regions, self-ARD tools.json, copy fixes", () => {
  const htmlFiles = [
    "index.html",
    "lighthouse-agentic-browsing/index.html",
    "robots-ai/index.html",
    "mcp-oauth/index.html",
    "agents-md/index.html",
    "ard/index.html",
    "404.html",
  ];

  // #24 og.png exists and is valid PNG
  const ogPath = path.join(DIST, "assets/og.png");
  assert.ok(fs.existsSync(ogPath), "Missing dist/assets/og.png");
  const ogBytes = fs.readFileSync(ogPath);
  assert.equal(ogBytes[0], 0x89);
  assert.equal(ogBytes[1], 0x50);

  for (const rel of htmlFiles) {
    const html = fs.readFileSync(path.join(DIST, rel), "utf8");
    // #25 ZERO inline style="..." attributes (strict CSP style-src 'self')
    assert.equal(/\sstyle="/i.test(html), false, `Inline style attribute found in ${rel}`);
    // #26 <noscript> fallback present
    assert.ok(html.includes("<noscript>"), `Missing <noscript> in ${rel}`);
    // #24 title <= 60 chars, description <= 155 chars, og:image + twitter:card
    const tm = html.match(/<title>([^<]+)<\/title>/);
    assert.ok(tm && tm[1].length <= 60, `Title too long in ${rel}: ${tm ? tm[1].length : 0}`);
    const dm = html.match(/<meta name="description" content="([^"]+)"/);
    assert.ok(dm && dm[1].length <= 155, `Description too long in ${rel}: ${dm ? dm[1].length : 0}`);
    assert.ok(html.includes('property="og:image"'), `Missing og:image in ${rel}`);
    assert.ok(html.includes('name="twitter:card"'), `Missing twitter:card in ${rel}`);
  }

  // #23 404.html must NOT have canonical or SoftwareApplication JSON-LD, and MUST have noindex
  const html404 = fs.readFileSync(path.join(DIST, "404.html"), "utf8");
  assert.equal(html404.includes('rel="canonical"'), false, "404.html must not have canonical");
  assert.equal(html404.includes("SoftwareApplication"), false, "404.html must not carry SoftwareApplication JSON-LD");
  assert.ok(html404.includes('name="robots" content="noindex"'), "404.html must have noindex");

  // #21 Home hero mentions Six tools (not Five)
  const home = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
  assert.equal(/Five deterministic/i.test(home), false);
  assert.ok(/Six deterministic/i.test(home));

  // #26 Live regions on tool outputs
  const lh = fs.readFileSync(path.join(DIST, "lighthouse-agentic-browsing/index.html"), "utf8");
  assert.ok(lh.includes('aria-live="polite"'));

  // #28 Robots page Content-Signal label says robots.txt directive, not header directive
  const rb = fs.readFileSync(path.join(DIST, "robots-ai/index.html"), "utf8");
  assert.equal(/Content-Signal<\/code> header directive/i.test(rb), false);

  // #17 Self ARD manifest lists agenticresources.dev tools (/tools.json) AND scores literal 1.0 in Lighthouse!
  assert.ok(fs.existsSync(path.join(DIST, "tools.json")), "Missing dist/tools.json");
  const selfArd = fs.readFileSync(path.join(DIST, ".well-known/ard.json"), "utf8");
  const ardObj = JSON.parse(selfArd);
  assert.ok(ardObj.entries.some((e) => e.url === "https://agenticresources.dev/tools.json"));
  const v = validateArdManifest(selfArd);
  assert.equal(v.ok, true);
  assert.equal(v.lighthouseScore, 1);
});
