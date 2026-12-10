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
