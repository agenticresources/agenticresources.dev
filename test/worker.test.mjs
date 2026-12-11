import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateArdManifest } from "../src/engine/ard.js";
import { simulateRobots } from "../src/engine/robots.js";
import { lintAgentInstructions } from "../src/engine/agents-md.js";
import { registerWebMcpTools, WEBMCP_TOOL_DEFINITIONS } from "../src/engine/webmcp.js";
import { buildAgentStackFiles } from "../src/engine/bundle.js";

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

test("Task 6 RED->GREEN: Worker returns 301 on /ard and /index.html, real 404 on /404 and /404.html, and 200 JSON on /tools.json", async () => {
  const mod = await import("../src/worker.ts");
  const worker = mod.default;

  const mockEnv = {
    ASSETS: {
      async fetch(req) {
        const u = new URL(req.url);
        if (u.pathname === "/404.html" || u.pathname === "/404") {
          return new Response("<html>404</html>", { status: 200, headers: { "Content-Type": "text/html" } });
        }
        if (u.pathname === "/tools.json") {
          return new Response('{"tools":[]}', { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (u.pathname === "/ard") {
          return new Response(null, { status: 307, headers: { Location: "/ard/" } });
        }
        if (u.pathname === "/index.html") {
          return new Response(null, { status: 307, headers: { Location: "/" } });
        }
        return new Response("Not Found", { status: 404 });
      },
    },
  };

  // #22 Non-trailing-slash page route -> 301 (not 307)
  const rArd = await worker.fetch(new Request("https://agenticresources.dev/ard"), mockEnv);
  assert.equal(rArd.status, 301);
  assert.equal(rArd.headers.get("location"), "https://agenticresources.dev/ard/");

  // #22 /index.html and /ard/index.html -> 301 (not 307)
  const rIdx = await worker.fetch(new Request("https://agenticresources.dev/index.html"), mockEnv);
  assert.equal(rIdx.status, 301);
  assert.equal(rIdx.headers.get("location"), "https://agenticresources.dev/");

  const rSubIdx = await worker.fetch(new Request("https://agenticresources.dev/ard/index.html"), mockEnv);
  assert.equal(rSubIdx.status, 301);
  assert.equal(rSubIdx.headers.get("location"), "https://agenticresources.dev/ard/");

  // #22 /404 and /404.html -> real HTTP 404 (not 200!)
  const r404a = await worker.fetch(new Request("https://agenticresources.dev/404"), mockEnv);
  assert.equal(r404a.status, 404);
  const r404b = await worker.fetch(new Request("https://agenticresources.dev/404.html"), mockEnv);
  assert.equal(r404b.status, 404);

  // /tools.json -> 200 application/json + CORS
  const rTools = await worker.fetch(new Request("https://agenticresources.dev/tools.json"), mockEnv);
  assert.equal(rTools.status, 200);
  assert.equal(rTools.headers.get("access-control-allow-origin"), "*");
});

test("Opus Final Review RED->GREEN (Worker): /404 handles ASSETS 307 cleanly without blank body, and 307->301 upgrade rejects cross-origin Location", async () => {
  const mod = await import("../src/worker.ts");
  const worker = mod.default;

  const assetsReturning307 = {
    ASSETS: {
      async fetch(req) {
        const u = new URL(req.url);
        // Simulate Cloudflare auto-trailing-slash returning 307 for /404.html -> /404
        if (u.pathname === "/404.html") {
          return new Response(null, { status: 307, headers: { Location: "/404" } });
        }
        if (u.pathname === "/404") {
          return new Response("<html><body>Real 404 body</body></html>", { status: 200, headers: { "Content-Type": "text/html" } });
        }
        if (u.pathname === "/evil-redirect") {
          return new Response(null, { status: 307, headers: { Location: "//evil.example/phish" } });
        }
        return new Response("Not Found", { status: 404 });
      },
    },
  };

  // Important #5: /404 & /404.html return real 404 WITH non-empty HTML body and NO Location header
  const r404 = await worker.fetch(new Request("https://agenticresources.dev/404"), assetsReturning307);
  assert.equal(r404.status, 404);
  assert.equal(r404.headers.get("location"), null);
  assert.match(await r404.text(), /Real 404 body/);

  // Important #6: cross-origin Location in ASSETS 307 MUST NOT become a 301 external open redirect
  const rEvil = await worker.fetch(new Request("https://agenticresources.dev/evil-redirect"), assetsReturning307);
  assert.notEqual(rEvil.status, 301);
  assert.equal(rEvil.headers.get("location"), null);

  // Minor OPSEC check: zero internal "claude-secrets" string in public bundle
  const secJs = fs.readFileSync(path.join(ROOT, "src/engine/security.js"), "utf8");
  assert.equal(secJs.includes("claude-secrets"), false);
});

test("Agentic A+ upgrade: api-catalog, AGENTS.md, explicit AI robots.txt, Content-Signal, Link, and Accept: text/markdown", async () => {
  // 1. Built artifacts: api-catalog, AGENTS.md, and all 6 Markdown twins
  for (const rel of [
    ".well-known/api-catalog",
    "AGENTS.md",
    "index.md",
    "lighthouse-agentic-browsing/index.md",
    "robots-ai/index.md",
    "mcp-oauth/index.md",
    "agents-md/index.md",
    "ard/index.md",
  ]) {
    assert.ok(fs.existsSync(path.join(DIST, rel)), `Missing built artifact: ${rel}`);
  }

  // RFC 9727 api-catalog JSON shape
  const apiCat = JSON.parse(fs.readFileSync(path.join(DIST, ".well-known/api-catalog"), "utf8"));
  assert.ok(Array.isArray(apiCat.linkset) && apiCat.linkset.length >= 2);
  assert.equal(apiCat.linkset[0].anchor, "https://agenticresources.dev/tools.json");

  // AGENTS.md lints cleanly with zero errors/warnings
  const agentsMd = fs.readFileSync(path.join(DIST, "AGENTS.md"), "utf8");
  const amRes = lintAgentInstructions(agentsMd, "agents-md");
  assert.equal(amRes.errors.length, 0, `AGENTS.md errors: ${JSON.stringify(amRes.errors)}`);
  assert.equal(amRes.warnings.length, 0, `AGENTS.md warnings: ${JSON.stringify(amRes.warnings)}`);

  // robots.txt allows all AI bots + Cloudflare-AI-Search + Content-Signal
  const robotsTxt = fs.readFileSync(path.join(DIST, "robots.txt"), "utf8");
  assert.match(robotsTxt, /User-agent:\s*Cloudflare-AI-Search/);
  const rbRes = simulateRobots(robotsTxt, "/");
  assert.equal(rbRes.results.filter((r) => !r.allowed).length, 0);

  // 2. Worker Accept: text/markdown negotiation & headers
  const mod = await import("../src/worker.ts");
  const worker = mod.default;
  assert.equal(mod.wantsMarkdown("text/markdown"), true);
  assert.equal(mod.wantsMarkdown("text/markdown, text/html;q=0.9"), true);
  assert.equal(mod.wantsMarkdown("text/html,application/xhtml+xml,*/*;q=0.8"), false);
  assert.equal(mod.wantsMarkdown("text/html, text/markdown;q=0.5"), false);
  assert.equal(mod.wantsMarkdown("text/markdown;q=0, text/html"), false);
  assert.equal(mod.wantsMarkdown("*/*"), false);

  const mockEnv = {
    ASSETS: {
      async fetch(req) {
        const u = new URL(req.url);
        if (u.pathname === "/index.md") {
          return new Response("# Agentic Resources\n\nClean markdown.\n", { status: 200, headers: { "Content-Type": "text/markdown" } });
        }
        if (u.pathname === "/") {
          return new Response("<!doctype html><html><body>HTML</body></html>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
        }
        if (u.pathname === "/.well-known/api-catalog") {
          return new Response('{"linkset":[]}', { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (u.pathname === "/AGENTS.md") {
          return new Response("# Agents\n", { status: 200, headers: { "Content-Type": "text/plain" } });
        }
        return new Response("Not Found", { status: 404 });
      },
    },
  };

  const rMd = await worker.fetch(new Request("https://agenticresources.dev/", { headers: { Accept: "text/markdown, text/html;q=0.9" } }), mockEnv);
  assert.equal(rMd.status, 200);
  assert.equal(rMd.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(rMd.headers.get("vary"), "Accept");
  assert.equal(rMd.headers.get("content-signal"), "ai-train=yes, search=yes, ai-input=yes");
  assert.match(rMd.headers.get("link") || "", /rel="api-catalog"/);
  assert.match(rMd.headers.get("link") || "", /rel="ard"/);
  assert.ok(Number(rMd.headers.get("x-markdown-tokens")) > 0);
  assert.match(await rMd.text(), /^# Agentic Resources/);

  const rHtml = await worker.fetch(new Request("https://agenticresources.dev/", { headers: { Accept: "text/html,*/*;q=0.8" } }), mockEnv);
  assert.equal(rHtml.status, 200);
  assert.match(rHtml.headers.get("content-type") || "", /text\/html/);
  assert.equal(rHtml.headers.get("vary"), "Accept");
  assert.equal(rHtml.headers.get("content-signal"), "ai-train=yes, search=yes, ai-input=yes");

  const rCat = await worker.fetch(new Request("https://agenticresources.dev/.well-known/api-catalog"), mockEnv);
  assert.equal(rCat.status, 200);
  assert.equal(rCat.headers.get("content-type"), "application/linkset+json; charset=utf-8");
  assert.equal(rCat.headers.get("access-control-allow-origin"), "*");

  const rAg = await worker.fetch(new Request("https://agenticresources.dev/AGENTS.md"), mockEnv);
  assert.equal(rAg.status, 200);
  assert.equal(rAg.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(rAg.headers.get("content-signal"), "ai-train=yes, search=yes, ai-input=yes");
});

test("Tier 1 WebMCP + Grokbot QA fixes + Stack ZIP Builder parity", async () => {
  // 1. WebMCP tool schema validity + spec-only annotations + async registration + strict runtime validation
  assert.equal(WEBMCP_TOOL_DEFINITIONS.length, 7);
  for (const t of WEBMCP_TOOL_DEFINITIONS) {
    assert.match(t.name, /^[a-zA-Z0-9_-]+$/);
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.annotations.untrustedContentHint, true);
    assert.equal("idempotentHint" in t.annotations, false);
    assert.equal("openWorldHint" in t.annotations, false);
    assert.equal(t.inputSchema.type, "object");
    assert.equal(t.inputSchema.additionalProperties, false);
  }

  // Unsupported browser -> clean no-op
  const noop = await registerWebMcpTools({});
  assert.equal(noop.supported, false);
  assert.equal(noop.registered.length, 0);

  // document.modelContext preferred (with async registerTool) + idempotent double call
  const registeredDoc = [];
  const docMc = {
    registerTool: async (def) => {
      await Promise.resolve();
      registeredDoc.push(def);
    },
  };
  const r1 = await registerWebMcpTools({ document: { modelContext: docMc } });
  assert.equal(r1.supported, true);
  assert.equal(r1.surface, "document.modelContext");
  assert.equal(registeredDoc.length, 7);
  const r2 = await registerWebMcpTools({ document: { modelContext: docMc } });
  assert.equal(r2.alreadyRegistered, true);
  assert.equal(registeredDoc.length, 7);

  // navigator.modelContext fallback
  const registeredNav = [];
  const navMc = { registerTool: async (def) => registeredNav.push(def) };
  const rNav = await registerWebMcpTools({ navigator: { modelContext: navMc } });
  assert.equal(rNav.supported, true);
  assert.equal(rNav.surface, "navigator.modelContext");
  assert.equal(registeredNav.length, 7);

  // Live deterministic execution via registered WebMCP tools (single-copy payload, no duplicate structuredContent)
  const parseToolPayload = (res) => {
    assert.equal("structuredContent" in res, false, "Must not duplicate payload in structuredContent");
    assert.equal(Array.isArray(res.content), true);
    return JSON.parse(res.content[0].text);
  };

  const ardTool = registeredDoc.find((t) => t.name === "validate_ard_manifest");
  const selfArd = fs.readFileSync(path.join(DIST, ".well-known/ard.json"), "utf8");
  const ardExec = parseToolPayload(await ardTool.execute({ manifest_json: selfArd }));
  assert.equal(ardExec.ok, true);
  assert.equal(ardExec.lighthouseScore, 1);

  const stackTool = registeredDoc.find((t) => t.name === "generate_well_known_stack");
  const stackExec = parseToolPayload(await stackTool.execute({ domain: "acme.dev", site_name: "Acme", include_a2a: true }));
  assert.equal(stackExec.ok, true);
  const paths = stackExec.files.map((f) => f.path);
  assert.ok(paths.includes(".well-known/api-catalog"));
  assert.ok(paths.includes("AGENTS.md"));
  assert.ok(paths.includes(".well-known/agent-card.json"));

  // A2A card includes protocolVersion and provider
  const a2aCard = JSON.parse(stackExec.files.find((f) => f.path === ".well-known/agent-card.json").content);
  assert.equal(a2aCard.protocolVersion, "1.0");
  assert.equal(a2aCard.provider.organization, "Acme");
  assert.equal(a2aCard.provider.url, "https://acme.dev/");

  // Strict runtime schema validation checks (Grokbot real-Chrome QA catches)
  const oauthTool = registeredDoc.find((t) => t.name === "validate_mcp_oauth_metadata");
  const badMode = parseToolPayload(await oauthTool.execute({ input: "{}", mode: "bogus" }));
  assert.equal(badMode.ok, false);
  assert.equal(badMode.code, "INVALID_ARGUMENTS");

  const badBool = parseToolPayload(await stackTool.execute({ domain: "acme.dev", include_mcp: "false" }));
  assert.equal(badBool.ok, false);
  assert.equal(badBool.code, "INVALID_ARGUMENTS");

  const extraKey = parseToolPayload(await stackTool.execute({ domain: "acme.dev", unknown_key: true }));
  assert.equal(extraKey.ok, false);
  assert.equal(extraKey.code, "INVALID_ARGUMENTS");

  const robotsTool = registeredDoc.find((t) => t.name === "simulate_ai_robots_txt");
  const missingRobots = parseToolPayload(await robotsTool.execute({}));
  assert.equal(missingRobots.ok, false);
  assert.equal(missingRobots.code, "INVALID_ARGUMENTS");

  // Generated AGENTS.md in Stack Builder passes our own linter with zero errors/warnings
  const genAgents = stackExec.files.find((f) => f.path === "AGENTS.md");
  const genLint = lintAgentInstructions(genAgents.content, "agents-md");
  assert.equal(genLint.errors.length, 0);
  assert.equal(genLint.warnings.length, 0);

  // Generated _headers includes Content-Signal and api-catalog
  const genHeaders = stackExec.files.find((f) => f.path === "_headers");
  assert.match(genHeaders.content, /Content-Signal:/);
  assert.match(genHeaders.content, /rel="api-catalog"/);

  // 2. Grokbot QA + SERP snippet hygiene fixes on built files
  const homeHtml = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
  assert.ok(homeHtml.includes('rel="alternate" type="text/markdown" href="https://agenticresources.dev/index.md"'));
  assert.ok(homeHtml.includes('"@type":"WebSite","name":"Agentic Resources"'));
  assert.ok(homeHtml.includes('<div class="noscript-banner" data-nosnippet>'));
  assert.ok(homeHtml.includes('<div class="trust-bar" data-nosnippet>'));
  assert.ok(homeHtml.includes('<div class="authority-box" data-nosnippet>'));
  const ardHtml = fs.readFileSync(path.join(DIST, "ard/index.html"), "utf8");
  assert.ok(ardHtml.includes('rel="alternate" type="text/markdown" href="https://agenticresources.dev/ard/index.md"'));
  assert.equal(/lossless/i.test(ardHtml), false);
  assert.equal(/lossless/i.test(fs.readFileSync(path.join(DIST, "ard/index.md"), "utf8")), false);
  assert.equal(/lossless/i.test(fs.readFileSync(path.join(DIST, "tools.json"), "utf8")), false);
  assert.ok(fs.existsSync(path.join(DIST, ".well-known/security.txt")));

  const agentsMd = fs.readFileSync(path.join(DIST, "AGENTS.md"), "utf8");
  assert.ok(agentsMd.includes("/.well-known/search"));
  assert.equal(/zero backend APIs/i.test(agentsMd), false);

  const toolsJson = JSON.parse(fs.readFileSync(path.join(DIST, "tools.json"), "utf8"));
  assert.equal(toolsJson.webmcp.readOnly, true);
  assert.equal(toolsJson.webmcp.tools.length, 7);

  // 3. Worker CSP connect-src 'self' (Lighthouse 13.7 fetch fix), clean Permissions-Policy, OPTIONS, direct .md CORS/charset, security.txt
  const mod = await import("../src/worker.ts");
  const worker = mod.default;
  assert.match(mod.STRICT_CSP, /connect-src 'self' https:\/\/cloudflareinsights\.com/);

  const mockEnv = {
    ASSETS: {
      async fetch(req) {
        const u = new URL(req.url);
        if (u.pathname === "/index.md") return new Response("# Home\n", { status: 200, headers: { "Content-Type": "text/markdown" } });
        if (u.pathname === "/.well-known/security.txt") return new Response("Contact: mailto:security@agenticweb.wiki\n", { status: 200 });
        return new Response("Not Found", { status: 404 });
      },
    },
  };

  const rOpt = await worker.fetch(new Request("https://agenticresources.dev/.well-known/ard.json", { method: "OPTIONS" }), mockEnv);
  assert.equal(rOpt.status, 204);
  assert.equal(rOpt.headers.get("access-control-allow-origin"), "*");
  assert.match(rOpt.headers.get("access-control-allow-methods") || "", /OPTIONS/);

  const rDirectMd = await worker.fetch(new Request("https://agenticresources.dev/index.md"), mockEnv);
  assert.equal(rDirectMd.status, 200);
  assert.equal(rDirectMd.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(rDirectMd.headers.get("access-control-allow-origin"), "*");
  assert.equal((rDirectMd.headers.get("permissions-policy") || "").includes("tools="), false, "Must not emit unrecognized tools= Permissions-Policy warning in Chrome");

  const rSec = await worker.fetch(new Request("https://agenticresources.dev/.well-known/security.txt"), mockEnv);
  assert.equal(rSec.status, 200);
  assert.equal(rSec.headers.get("content-type"), "text/plain; charset=utf-8");

  // Also test buildAgentStackFiles directly for vercel.json parity
  const vStack = buildAgentStackFiles({ domain: "acme.dev", hostPlatform: "vercel" });
  const vj = JSON.parse(vStack.files.find((f) => f.path === "vercel.json").content);
  assert.ok(vj.routes.some((r) => String(r.src).includes("api-catalog")));
});
