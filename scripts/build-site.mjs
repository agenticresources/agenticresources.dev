#!/usr/bin/env node
/**
 * Deterministic static site builder for agenticresources.dev.
 * Outputs dist/ ready for Cloudflare Workers Assets.
 * Enforces zero inline style="" attributes under strict CSP style-src 'self'.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const BASE = "https://agenticresources.dev";
const OG_IMAGE = `${BASE}/assets/og.png`;
const CF_RUM_TOKEN = "3c318f6b9bed451986597cd7ab741ce5";

const NAV_ITEMS = [
  { href: "/", label: "Stack Builder" },
  { href: "/lighthouse-agentic-browsing/", label: "Lighthouse" },
  { href: "/robots-ai/", label: "Robots AI" },
  { href: "/mcp-oauth/", label: "MCP OAuth" },
  { href: "/agents-md/", label: "AGENTS.md" },
  { href: "/ard/", label: "ARD v0.91" },
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeOut(relPath, content) {
  const full = path.join(DIST, relPath);
  ensureDir(path.dirname(full));
  fs.writeFileSync(full, content, "utf8");
}

function copyOut(srcRel, dstRel) {
  const full = path.join(DIST, dstRel);
  ensureDir(path.dirname(full));
  fs.copyFileSync(path.join(ROOT, srcRel), full);
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function layout({ route, outFile, title, description, eyebrow, heading, lede, bodyHtml, specLink, specLabel, isErrorPage = false }) {
  const canonical = `${BASE}${route}`;
  const mdUrl = outFile ? `${BASE}/${outFile.replace(/index\.html$/, "index.md")}` : `${BASE}/index.md`;
  const navHtml = NAV_ITEMS.map((item) => {
    const cur = item.href === route ? ' aria-current="page"' : "";
    return `<a href="${item.href}"${cur}>${esc(item.label)}</a>`;
  }).join("");

  const websiteJsonLd =
    !isErrorPage && route === "/"
      ? `\n<script type="application/ld+json">${JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Agentic Resources",
          alternateName: "agenticresources.dev",
          url: `${BASE}/`,
        })}</script>`
      : "";

  const jsonLdTag = isErrorPage
    ? ""
    : `<script type="application/ld+json">${JSON.stringify({
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: title,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web Browser",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        url: canonical,
        description,
        publisher: { "@type": "Organization", name: "Belgravia Labs", url: "https://agenticweb.wiki/" },
      })}</script>${websiteJsonLd}`;

  const canonicalOrNoindex = isErrorPage
    ? '<meta name="robots" content="noindex">'
    : `<link rel="canonical" href="${esc(canonical)}">`;

  const authorityHtml = specLink
    ? `<div class="authority-box" data-nosnippet>
        <div>
          <strong>Spec Authority &amp; Agent MCP</strong>
          <p class="small">Need the full primary-source specification, adoption analytics, or automated CLI/IDE validation?</p>
        </div>
        <div class="toolbar m-0">
          <a class="btn sm" href="${esc(specLink)}">${esc(specLabel || "Read Spec on agenticweb.wiki")}</a>
          <a class="btn sm primary" href="https://agenticweb.wiki/connect/">Connect agenticweb.wiki/mcp</a>
        </div>
      </div>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonicalOrNoindex}
<link rel="ard" href="${BASE}/.well-known/ard.json">
<link rel="api-catalog" href="${BASE}/.well-known/api-catalog">
${isErrorPage ? "" : `<link rel="alternate" type="text/markdown" href="${esc(mdUrl)}">`}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(isErrorPage ? BASE + "/" : canonical)}">
<meta property="og:site_name" content="Agentic Resources">
<meta property="og:image" content="${OG_IMAGE}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${OG_IMAGE}">
<meta name="theme-color" content="#0c0c0b">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="96x96" href="/assets/favicon.png">
<link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png">
<link rel="stylesheet" href="/assets/style.css">
${jsonLdTag}
</head>
<body>
<header class="top">
  <div class="wrap">
    <a class="brand" href="/"><span class="brand-dot" aria-hidden="true"></span><span>agenticresources.dev</span></a>
    <nav aria-label="Tools">${navHtml}</nav>
  </div>
</header>
<main>
  <section class="hero">
    <div class="wrap">
      <p class="eyebrow">${esc(eyebrow)}</p>
      <h1>${esc(heading)}</h1>
      <p class="lede">${esc(lede)}</p>
      <div class="trust-bar" data-nosnippet>
        <span class="pill ok">100% Browser-Local · Zero Server Uploads</span>
        <span class="pill">Zero SSRF · Deterministic Rules</span>
        <a class="pill" href="https://agenticweb.wiki/">Encyclopedia &amp; Analytics → agenticweb.wiki</a>
      </div>
      <noscript><div class="noscript-banner" data-nosnippet>JavaScript is disabled. These tools run 100% locally in your browser without server uploads — enable JavaScript to run interactive validators and generators, or use <a href="https://agenticweb.wiki/connect/">agenticweb.wiki/mcp</a> from your terminal.</div></noscript>
    </div>
  </section>
  <div class="wrap">
    ${bodyHtml}
    ${authorityHtml}
  </div>
</main>
<footer class="foot">
  <div class="wrap">
    <div>
      <strong>agenticresources.dev</strong> — Browser-local problem-solving workbench for the Agentic Web.
      Built by <a href="https://agenticweb.wiki/about/">Belgravia Labs</a>.
    </div>
    <nav aria-label="Footer">
      <a href="/.well-known/ard.json">ard.json</a>
      <a href="/.well-known/api-catalog">api-catalog</a>
      <a href="/tools.json">tools.json</a>
      <a href="/llms.txt">llms.txt</a>
      <a href="/AGENTS.md">AGENTS.md</a>
      <a href="/robots.txt">robots.txt</a>
      <a href="https://agenticweb.wiki/">agenticweb.wiki</a>
      <a href="https://agenticweb.wiki/connect/">MCP Server</a>
    </nav>
  </div>
</footer>
<script type="module" src="/assets/ui.js"></script>
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${CF_RUM_TOKEN}"}'></script>
</body>
</html>
`;
}

// --- Page Bodies (Zero inline style="" attributes!) ---
const HOME_BODY = `
<section class="section">
  <h2>Problem-Solving Tools</h2>
  <div class="grid-3">
    <a class="tool-card" href="/lighthouse-agentic-browsing/">
      <div>
        <div class="meta">Chrome Lighthouse 13.7</div>
        <h3>Agentic Browsing Fixer &amp; Soft-404 Recipes</h3>
        <p>Drop your Lighthouse JSON to diagnose all 7 Agentic Browsing audits and fix the <code>ai-catalog.json schema is invalid</code> SPA soft-404 trap.</p>
      </div>
      <span class="pill">Open Debugger →</span>
    </a>
    <a class="tool-card" href="/robots-ai/">
      <div>
        <div class="meta">RFC 9309 + Content-Signal</div>
        <h3>AI Bot robots.txt Simulator &amp; Builder</h3>
        <p>Resolve exact RFC 9309 rules across 24 AI bots (Training vs Search vs Live Fetch) and detect silent Cloudflare blocks.</p>
      </div>
      <span class="pill">Open Simulator →</span>
    </a>
    <a class="tool-card" href="/mcp-oauth/">
      <div>
        <div class="meta">OAuth 2.1 · RFC 9728 · SEP-991</div>
        <h3>MCP OAuth &amp; CIMD Debugger</h3>
        <p>Pre-flight check <code>oauth-protected-resource</code>, <code>WWW-Authenticate</code> (401 &amp; 403 step-up), RFC 8414, and CIMD metadata.</p>
      </div>
      <span class="pill">Open Debugger →</span>
    </a>
    <a class="tool-card" href="/agents-md/">
      <div>
        <div class="meta">Harnesses &amp; Skills</div>
        <h3>AGENTS.md / SKILL.md Bloat Linter</h3>
        <p>Audit per-turn token tax, flag rules better moved to hooks/linters, scan for hidden prompt-injection &amp; <code>../</code> escapes, and convert formats.</p>
      </div>
      <span class="pill">Open Linter →</span>
    </a>
    <a class="tool-card" href="/ard/">
      <div>
        <div class="meta">ARD v0.91 + IETF DAWN</div>
        <h3>ARD Validator &amp; ai-catalog.json Migrator</h3>
        <p>Validate ARD v0.91 conformance locally with Chrome Lighthouse parity and 1-click migrate legacy <code>ai-catalog.json</code> files.</p>
      </div>
      <span class="pill">Open Migrator →</span>
    </a>
    <a class="tool-card" href="https://agenticweb.wiki/connect/">
      <div>
        <div class="meta">For Coding Agents</div>
        <h3>Automate Over MCP</h3>
        <p>Connect Claude Code, Cursor, or Codex to <code>https://agenticweb.wiki/mcp</code> for deterministic offline validation and 132+ spec lookups.</p>
      </div>
      <span class="pill">View MCP Endpoint →</span>
    </a>
  </div>
</section>

<section class="section" id="tool-bundle">
  <h2>All-in-One <code>.well-known/</code> Stack ZIP Builder</h2>
  <p class="small">Generate only the files your site actually runs (SEP-2127 MCP Server Card, A2A Agent Card, ARD manifest, <code>llms.txt</code>, <code>robots.txt</code>, and host headers). Built locally in your browser.</p>
  <div class="grid-2 mt-16">
    <div class="card">
      <label class="field-label" for="b-domain">Domain</label>
      <input type="text" id="b-domain" value="example.com" placeholder="yourdomain.com">

      <label class="field-label" for="b-name">Site / Product Name</label>
      <input type="text" id="b-name" value="Acme API" placeholder="Acme API">

      <label class="field-label" for="b-desc">One-line Description for Agents</label>
      <input type="text" id="b-desc" value="Documentation and MCP tools for Acme API." placeholder="What agents can read or call here">

      <div class="grid-2">
        <div>
          <label class="field-label" for="b-type">Site Type</label>
          <select id="b-type">
            <option value="saas">SaaS / API (with MCP)</option>
            <option value="docs">Documentation / Content</option>
            <option value="commerce">Commerce / Storefront</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="b-host">Hosting Headers</label>
          <select id="b-host">
            <option value="cloudflare">Cloudflare Pages / Workers (_headers)</option>
            <option value="vercel">Vercel (vercel.json)</option>
          </select>
        </div>
      </div>

      <label class="field-label" for="b-mcp">MCP Endpoint URL (auto-follows Domain unless customized)</label>
      <input type="url" id="b-mcp" value="https://example.com/mcp" placeholder="https://yourdomain.com/mcp">

      <div class="checkbox-row">
        <label><input type="checkbox" id="b-inc-mcp" checked> Include SEP-2127 MCP Server Card</label>
        <label><input type="checkbox" id="b-inc-a2a"> Include A2A v1.0 Agent Card</label>
        <label><input type="checkbox" id="b-inc-llms-ard"> List llms.txt inside ard.json (note: text/markdown scores 0.9 in Lighthouse)</label>
        <label><input type="checkbox" id="b-train"> Allow AI model training crawlers in robots.txt</label>
      </div>

      <div id="b-error" role="status" aria-live="polite"></div>

      <div class="toolbar mt-14">
        <button type="button" class="btn primary" id="b-download">Download Stack ZIP</button>
        <button type="button" class="btn" id="b-copy">Copy Active File</button>
      </div>
    </div>

    <div class="card">
      <div class="tabs" id="b-tabs"></div>
      <pre class="code-out" id="b-preview" aria-live="polite"></pre>
    </div>
  </div>
</section>

<section class="section ref-guide" id="guide-agent-ready-stack">
  <h2>Minimal Agent-Ready Website Files Cheat Sheet</h2>
  <p>You do not need every emerging manifest to make a website readable and verifiable by AI agents. Ship the five baseline files below first, and add MCP or A2A cards only when you actually run those endpoints.</p>
  <div class="card mt-14 table-wrap">
    <table class="res-table">
      <thead>
        <tr><th>File / Signal</th><th>Recommended Content-Type</th><th>Purpose &amp; When to Ship</th></tr>
      </thead>
      <tbody>
        <tr><td><code>/.well-known/ard.json</code></td><td><code>application/ard+json</code></td><td>Agentic Resource Discovery (ARD v0.91) manifest audited by Lighthouse 13.7 (advertise via <code>Link: &lt;/.well-known/ard.json&gt;; rel="ard"</code>).</td></tr>
        <tr><td><code>/.well-known/api-catalog</code></td><td><code>application/linkset+json</code></td><td>RFC 9727 linkset (supports <code>HEAD</code>, optional <code>profile="https://www.rfc-editor.org/info/rfc9727"</code>, and <code>Link: rel="api-catalog"</code>) listing your machine APIs and docs.</td></tr>
        <tr><td><code>/llms.txt</code></td><td><code>text/markdown</code></td><td>Curated Markdown index (<code>llmstxt.org</code> requires an <code># H1</code>; Lighthouse 13.7's <code>llms-txt</code> audit also checks &ge; 50 chars and at least one Markdown link).</td></tr>
        <tr><td><code>/AGENTS.md</code></td><td><code>text/markdown</code></td><td>Repo-root coding-agent convention (optionally mirrored at site root); keep lean (&le; ~1,500 tokens as a practical heuristic).</td></tr>
        <tr><td><code>/robots.txt</code></td><td><code>text/plain</code></td><td>RFC 9309 crawler rules separating AI Search, Live User Fetchers, and Training bots — optionally paired with Cloudflare's <code>Content-Signal</code> and ARD's <code>Agentmap:</code> extensions.</td></tr>
        <tr><td><code>/.well-known/mcp/server-card.json</code></td><td><code>application/mcp-server-card+json</code></td><td>Optional SEP-2127 MCP Server Card (Final on MCP Extensions Track) — include only if you host a live Streamable HTTP MCP server.</td></tr>
      </tbody>
    </table>
  </div>
  <div class="grid-2 mt-14">
    <div class="card">
      <h3>Hosting Gotcha: Pages vs. Workers Static Assets</h3>
      <ul class="ref-list">
        <li><strong>Kill SPA soft-404s:</strong> Never let a catch-all rewrite return <code>HTTP 200 text/html</code> for missing <code>/.well-known/*</code> paths — Lighthouse fails that immediately as malformed JSON.</li>
        <li><strong>Cloudflare Pages BIC (Error 1010):</strong> Per Cloudflare docs, Cloudflare Pages enforces Browser Integrity Check on its managed <code>pages.dev</code> layer even for Pages custom domains (blocking bare Python <code>urllib</code> with <code>403 1010</code>). For protocol/API origins where raw stdlib probes matter, deploy on <strong>Cloudflare Workers Static Assets</strong> with a custom domain so your zone controls <code>browser_check</code> directly.</li>
      </ul>
    </div>
    <div class="card">
      <h3>Callable Locally via Read-Only WebMCP</h3>
      <ul class="ref-list">
        <li><strong>Browser agents (Chrome 149+ / Edge 150+ Origin Trial or WebMCP flag):</strong> All 7 deterministic validators and generators on this site register automatically on <code>document.modelContext</code> (with <code>navigator.modelContext</code> fallback) as read-only local tools (<code>readOnlyHint: true</code>, zero network uploads).</li>
        <li><strong>CLI &amp; IDE agents:</strong> Connect headless coding agents via <a href="https://agenticweb.wiki/connect/">agenticweb.wiki/connect/</a> for 132+ primary-source protocol lookups and offline manifest linting.</li>
      </ul>
    </div>
  </div>
</section>
`;

const LIGHTHOUSE_BODY = `
<section class="section" id="tool-lighthouse">
  <h2>1. Drop Your Lighthouse / PageSpeed JSON Report</h2>
  <p class="small">Everything parses locally in your browser (supports Chrome DevTools Lighthouse 13.7 JSON and PageSpeed Insights API JSON up to 8 MB).</p>
  <div class="grid-2 mt-16">
    <div class="card">
      <div class="dropzone" id="lh-drop">
        <span class="small">Drag &amp; drop a Lighthouse <code>.json</code> report here, or choose a file:</span>
        <label class="btn sm" for="lh-file">Upload JSON</label>
        <input type="file" id="lh-file" accept=".json,application/json" hidden>
      </div>
      <div class="toolbar">
        <button type="button" class="btn primary" id="lh-run">Analyze Report</button>
        <button type="button" class="btn" id="lh-sample">Load Failing SPA Sample</button>
      </div>
      <label class="field-label" for="lh-input">Lighthouse JSON</label>
      <textarea id="lh-input" spellcheck="false"></textarea>
    </div>
    <div class="card">
      <h3>Agentic Browsing Diagnosis (7 Audits)</h3>
      <div id="lh-output" role="status" aria-live="polite"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Fix <code>ai-catalog.json schema is invalid</code> (SPA Soft-404 Recipes)</h2>
  <p class="small">Most failures happen because single-page apps return <code>HTTP 200 text/html</code> (<code>index.html</code>) for missing <code>/.well-known/ard.json</code> or <code>/llms.txt</code> paths. Pick your host for exact config:</p>
  <div class="grid-2 mt-14">
    <div class="card">
      <label class="field-label" for="lh-host">Select Host / Framework</label>
      <select id="lh-host">
        <option value="cloudflare-pages">Cloudflare Pages / Workers Assets</option>
        <option value="vercel">Vercel (SPA / Vite / React)</option>
        <option value="nextjs">Next.js (App Router)</option>
        <option value="netlify">Netlify</option>
        <option value="nginx">Nginx</option>
        <option value="wordpress">WordPress / Apache (.htaccess)</option>
      </select>
      <h3 id="lh-recipe-title" class="mt-16"></h3>
      <p id="lh-recipe-summary" class="small mb-14"></p>
      <div class="toolbar">
        <button type="button" class="btn primary sm" id="lh-recipe-copy">Copy Config Snippet</button>
        <button type="button" class="btn sm" data-copy-target="lh-curl">Copy Live curl Test</button>
      </div>
      <label class="field-label">Test Your Live Origin From Terminal (Zero Server Proxy)</label>
      <pre class="code-out" id="lh-curl">curl -sSI https://YOUR-DOMAIN/.well-known/ard.json https://YOUR-DOMAIN/.well-known/ai-catalog.json https://YOUR-DOMAIN/llms.txt | grep -iE '^(HTTP/|content-type:)'</pre>
    </div>
    <div class="card">
      <pre class="code-out" id="lh-recipe-code"></pre>
    </div>
  </div>
</section>

<section class="section ref-guide" id="guide-lighthouse-errors">
  <h2>Lighthouse 13.7 Agentic Browsing Error Decoder</h2>
  <p>Unlike Performance or SEO (0–100 weighted scores), Lighthouse's <strong>Agentic Browsing</strong> category displays a pass fraction across applicable audits. Audits marked <code>Not Applicable</code> (such as WebMCP when you do not expose tools yet) do not penalize your score, whereas runtime <code>error</code> audits count against the denominator.</p>
  <div class="card mt-14 table-wrap">
    <table class="res-table">
      <thead>
        <tr><th>Exact Lighthouse Failure / Warning</th><th>Root Cause</th><th>Fastest Fix</th></tr>
      </thead>
      <tbody>
        <tr><td><code>Unexpected token '&lt;', "&lt;!doctype "... is not valid JSON</code></td><td>SPA catch-all returned <code>200 OK</code> HTML (<code>index.html</code>) for missing <code>/.well-known/ard.json</code>.</td><td>Exclude <code>/.well-known/*</code> and <code>/llms.txt</code> from rewrites and return real <code>HTTP 404</code> (see Section 2 recipes above).</td></tr>
        <tr><td><code>ai-catalog.json schema is invalid</code> / legacy location (<code>0.9</code>)</td><td>Manifest uses legacy <code>urn:ai:</code> / <code>id</code> keys or only exists at <code>/.well-known/ai-catalog.json</code>.</td><td>Serve valid ARD v0.91 at <code>/.well-known/ard.json</code> with <code>application/ard+json</code> and <code>Link: rel="ard"</code>.</td></tr>
        <tr><td><code>llms.txt is invalid</code></td><td>File is under 50 chars, lacks an <code># H1</code> heading, has zero Markdown links, or returned HTML.</td><td>Serve <code>text/markdown; charset=utf-8</code> with an <code># H1</code> and at least one <code>[Title](https://...)</code> link, or return <code>404</code>.</td></tr>
        <tr><td>CSP blocks Lighthouse fetch of <code>/llms.txt</code> or <code>ard.json</code></td><td>Strict <code>Content-Security-Policy</code> omits <code>'self'</code> in <code>connect-src</code> (or <code>default-src</code> when <code>connect-src</code> is absent), blocking the in-page audit fetch.</td><td>Allow same-origin reads via <code>connect-src 'self'</code> while keeping third-party egress locked down.</td></tr>
        <tr><td><code>ard-schema</code> scores <code>0.9</code> instead of <code>1.0</code></td><td>Missing <code>representativeQueries</code> (2–5 recommended), unrecognized media type like <code>text/html</code>, or broken advertised link.</td><td>Use ARD-recognized media types (<code>application/json</code>, <code>application/mcp-server-card+json</code>, <code>application/openapi+json</code>) and 2–5 queries per entry.</td></tr>
        <tr><td><code>Unknown directive Agentmap</code> in <code>robots-txt</code></td><td>Older Lighthouse (&lt; 13.7.0) flagged non-RFC 9309 directives like <code>Agentmap:</code> (and custom extensions like <code>Content-Signal:</code>) as SEO errors.</td><td>Upgrade to Lighthouse 13.7.0+ (released Dec 2, 2026, adding <code>Agentmap:</code> support) or advertise ARD via the HTTP <code>Link: rel="ard"</code> header.</td></tr>
      </tbody>
    </table>
  </div>
</section>
`;

const ROBOTS_BODY = `
<section class="section" id="tool-robots">
  <h2>1. Simulate Effective Rules Across 24 AI Bots (RFC 9309)</h2>
  <p class="small">Evaluates exact RFC 9309 case-insensitive product tokens, percent-decoded paths (or pasted full URLs), hidden Cloudflare Managed blocks, and fetchers that may ignore <code>robots.txt</code>.</p>
  <div class="grid-2 mt-16">
    <div class="card">
      <div class="toolbar">
        <button type="button" class="btn primary" id="rb-run">Simulate Rules</button>
        <button type="button" class="btn" id="rb-sample">Load Cloudflare Trap Sample</button>
        <button type="button" class="btn" id="rb-use-gen">Test Generated Below</button>
      </div>
      <label class="field-label" for="rb-path">Test URL or Path</label>
      <input type="text" id="rb-path" value="/" placeholder="/docs/getting-started or https://example.com/docs">
      <label class="field-label" for="rb-input">robots.txt Content</label>
      <textarea id="rb-input" spellcheck="false"></textarea>
      <label class="field-label">Fetch Your Live robots.txt Locally</label>
      <div class="toolbar"><button type="button" class="btn sm" data-copy-target="rb-curl">Copy curl Command</button></div>
      <pre class="code-out" id="rb-curl">curl -sS https://YOUR-DOMAIN/robots.txt</pre>
    </div>
    <div class="card">
      <h3>Effective Bot Resolution</h3>
      <div id="rb-output" role="status" aria-live="polite"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Generate Clean AI-Bot <code>robots.txt</code> + <code>Content-Signal</code> + <code>Agentmap:</code></h2>
  <div class="grid-2 mt-14">
    <div class="card">
      <label class="field-label" for="rb-gen-domain">Your Domain</label>
      <input type="text" id="rb-gen-domain" value="example.com">
      <div class="checkbox-row">
        <label><input type="checkbox" id="rb-gen-search" checked> Allow AI Search &amp; Citations (OAI-SearchBot, PerplexityBot, Claude-SearchBot, Meta-WebIndexer)</label>
        <label><input type="checkbox" id="rb-gen-live" checked> Allow Live User Fetchers (ChatGPT-User, Claude-User, Claude-Agent, Perplexity-User, Meta-ExternalFetcher)</label>
        <label><input type="checkbox" id="rb-gen-train"> Allow Model Training Crawlers (GPTBot, ClaudeBot, CCBot, Bytespider)</label>
        <label><input type="checkbox" id="rb-gen-signal" checked> Include Cloudflare <code>Content-Signal</code> directive in robots.txt</label>
        <label><input type="checkbox" id="rb-gen-agentmap" checked> Include ARD <code>Agentmap:</code> (Lighthouse 13.7+ compatible)</label>
      </div>
      <button type="button" class="btn primary sm" id="rb-gen-copy">Copy Generated robots.txt</button>
    </div>
    <div class="card">
      <pre class="code-out" id="rb-gen-out"></pre>
    </div>
  </div>
</section>

<section class="section ref-guide" id="guide-robots-ai">
  <h2>AI Crawler Policy &amp; Cloudflare Trap Guide</h2>
  <p>Most accidental AI search de-indexing happens because site owners block training bots with broad wildcards, leave WAF "Block AI bots" rules enabled, or overlook Cloudflare's auto-prepended managed <code>robots.txt</code> block.</p>
  <div class="grid-2 mt-14">
    <div class="card">
      <h3>Separate the 3 AI Bot Roles</h3>
      <ul class="ref-list">
        <li><strong>Search &amp; AI Citations:</strong> <code>OAI-SearchBot</code>, <code>Claude-SearchBot</code>, <code>PerplexityBot</code>, <code>Meta-WebIndexer</code>, plus core search crawlers <code>Googlebot</code>, <code>Bingbot</code>, and <code>Applebot</code> (blocking <code>Googlebot</code>/<code>Bingbot</code> removes you from classic search as well as AI answers).</li>
        <li><strong>Live User Fetchers:</strong> <code>ChatGPT-User</code>, <code>Claude-User</code>, <code>Perplexity-User</code>, <code>Meta-ExternalFetcher</code>. Triggered when a human pastes your link into chat; some explicitly document bypassing <code>robots.txt</code>, so enforce real access control at auth/WAF.</li>
        <li><strong>Model Training Crawlers:</strong> <code>GPTBot</code>, <code>ClaudeBot</code>, <code>Meta-ExternalAgent</code>, <code>Google-Extended</code> (also covers Gemini Apps grounding), <code>Applebot-Extended</code>, <code>CCBot</code>, and <code>Bytespider</code> (widely reported to ignore <code>robots.txt</code>). You can disallow training crawlers while keeping AI Search allowed.</li>
      </ul>
    </div>
    <div class="card">
      <h3>4 Common RFC 9309 &amp; Edge Gotchas</h3>
      <ul class="ref-list">
        <li><strong><code># BEGIN Cloudflare Managed content</code>:</strong> Cloudflare's Managed <code>robots.txt</code> toggle prepends <code>Disallow: /</code> stanzas (primarily targeting AI training bots). Under strict RFC 9309 group merging an equal-length <code>Allow: /</code> wins, but non-RFC first-match parsers — or files without explicit per-bot allows — will block those bots. Turn off <strong>Managed robots.txt</strong> in Cloudflare's Bots / AI Crawl Control settings if you manage your own file.</li>
        <li><strong>Exact token matching:</strong> Under RFC 9309, <code>User-agent: Claude</code> does <em>not</em> match <code>ClaudeBot</code> or <code>Claude-SearchBot</code> — name each product token explicitly.</li>
        <li><strong><code>Content-Signal</code> preferences:</strong> Cloudflare's <code>Content-Signal: search=yes, ai-input=yes, ai-train=no</code> (supported in <code>robots.txt</code> and preserved as an HTTP header by Cloudflare Markdown for Agents; distinct from IETF AIPREF's <code>Content-Usage</code>) is an advisory preference signal with no technical enforcement on its own.</li>
        <li><strong>Always-allowed path &amp; size cap:</strong> Per RFC 9309, <code>/robots.txt</code> itself is always fetchable even under <code>Disallow: /</code>, and crawlers may truncate files beyond <code>500 KiB</code>.</li>
      </ul>
    </div>
  </div>
</section>
`;

const MCP_OAUTH_BODY = `
<section class="section" id="tool-mcp-oauth">
  <h2>1. Validate MCP OAuth 2.1 / RFC 9728 / CIMD Metadata</h2>
  <p class="small">Paste your <code>/.well-known/oauth-protected-resource</code> (RFC 9728), <code>/.well-known/oauth-authorization-server</code> (RFC 8414), 401/403 <code>WWW-Authenticate</code> headers, or SEP-991 CIMD client metadata JSON.</p>
  <div class="grid-2 mt-16">
    <div class="card">
      <div class="toolbar">
        <button type="button" class="btn primary" id="mo-run">Validate</button>
        <button type="button" class="btn" id="mo-broken">Load Broken RFC 9728</button>
        <button type="button" class="btn" id="mo-clean">Load Clean Example</button>
      </div>
      <label class="field-label" for="mo-mode">Document Mode</label>
      <select id="mo-mode">
        <option value="auto">Auto-Detect (RFC 9728 / RFC 8414 / CIMD / WWW-Authenticate)</option>
        <option value="rfc9728">RFC 9728 Protected Resource Metadata</option>
        <option value="rfc8414">RFC 8414 Authorization Server Metadata</option>
        <option value="cimd">SEP-991 OAuth CIMD Client Metadata</option>
        <option value="www-authenticate">401 / 403 WWW-Authenticate Header</option>
      </select>
      <label class="field-label" for="mo-input">Raw Metadata or Header</label>
      <textarea id="mo-input" spellcheck="false"></textarea>
      <label class="field-label">Inspect Your Live MCP Server 401 &amp; Discovery Locally</label>
      <div class="toolbar"><button type="button" class="btn sm" data-copy-target="mo-curl">Copy curl Command</button></div>
      <pre class="code-out" id="mo-curl">curl -sSI https://YOUR-MCP-HOST/mcp | grep -i '^www-authenticate:'
curl -sS https://YOUR-MCP-HOST/.well-known/oauth-protected-resource/mcp</pre>
    </div>
    <div class="card">
      <h3>Pre-Flight Diagnosis</h3>
      <div id="mo-output" role="status" aria-live="polite"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Generate Compliant RFC 9728 + 401 / 403 Challenges</h2>
  <div class="grid-2 mt-14">
    <div class="card">
      <label class="field-label" for="mo-gen-domain">MCP Hostname</label>
      <input type="text" id="mo-gen-domain" value="mcp.example.com">
      <label class="field-label" for="mo-gen-path">MCP Endpoint Path</label>
      <input type="text" id="mo-gen-path" value="/mcp">
      <label class="field-label" for="mo-gen-issuer">OAuth Authorization Server Issuer</label>
      <input type="url" id="mo-gen-issuer" value="https://auth.example.com">
      <div class="toolbar mt-14">
        <button type="button" class="btn primary sm" id="mo-copy-json">Copy RFC 9728 JSON</button>
      </div>
    </div>
    <div class="card">
      <label class="field-label" id="mo-gen-path-label">/.well-known/oauth-protected-resource/mcp</label>
      <pre class="code-out" id="mo-gen-json"></pre>
      <label class="field-label">401 Initial Challenge Header</label>
      <pre class="code-out" id="mo-gen-hdr"></pre>
      <label class="field-label">403 Step-Up Challenge Header (MCP 2026-07-28)</label>
      <pre class="code-out" id="mo-gen-stepup"></pre>
    </div>
  </div>
</section>

<section class="section ref-guide" id="guide-mcp-oauth">
  <h2>MCP OAuth 2.1 &amp; RFC 9728 Troubleshooting Checklist</h2>
  <p>Authorization is optional in MCP (public read-only servers need no auth, and local <code>stdio</code> servers do not use OAuth). Protected remote Streamable HTTP MCP servers act as OAuth 2.1 Resource Servers: verify the discovery chain in order — <code>401 WWW-Authenticate</code> (optional <code>resource_metadata</code> pointer, falling back to well-known PRM since <code>2025-11-25</code>) &rarr; <code>/.well-known/oauth-protected-resource</code> &rarr; Authorization Server metadata (RFC 8414 or OIDC <code>/.well-known/openid-configuration</code>).</p>
  <div class="grid-2 mt-14">
    <div class="card">
      <h3>5 Production Failure Modes (and Fixes)</h3>
      <ul class="ref-list">
        <li><strong>Path-scoped RFC 9728 URL mismatch:</strong> If your MCP server lives at <code>https://api.example.com/v1/mcp</code>, clients check <code>/.well-known/oauth-protected-resource/v1/mcp</code> (preserving any query string). Serve metadata there (plus CORS if browser clients connect) and point <code>resource_metadata="..."</code> to that exact HTTPS URL.</li>
        <li><strong>IdP rejects Dynamic Client Registration (DCR):</strong> Enterprise IdPs (Okta, Entra ID) rarely allow open RFC 7591 <code>/register</code> — and generally do not natively implement CIMD yet either. Per MCP's onboarding order, use pre-registered client IDs on legacy IdPs, or put a CIMD-capable authorization server/gateway in front advertising SEP-991 <code>client_id_metadata_document_supported: true</code>.</li>
        <li><strong><code>resource</code> / <code>aud</code> trailing-slash mismatch:</strong> Per RFC 9728 &sect;3.3, clients verify that PRM <code>resource</code> matches the MCP URL they connected to, and the resource server validates RFC 8707 audience (<code>aud</code>) on incoming tokens — keep <code>resource</code> canonical (no stray trailing slashes or <code>#fragments</code>).</li>
        <li><strong>RFC 8414, OIDC &amp; RFC 9207 issuer errors:</strong> <code>issuer</code> must be clean HTTPS with zero query/fragment (and match the auth response <code>iss</code> byte-for-byte when <code>authorization_response_iss_parameter_supported</code> is set). MCP OAuth 2.1 also requires <code>code</code> in <code>response_types_supported</code> and <code>S256</code> PKCE; check issuer path-insertion and OIDC <code>openid-configuration</code> fallback for IdPs like Entra ID.</li>
        <li><strong><code>403 insufficient_scope</code> step-up loop:</strong> Under MCP OAuth (<code>2025-11-25</code> / <code>2026-07-28</code>), return <code>WWW-Authenticate: Bearer error="insufficient_scope", scope="..."</code> naming the missing scopes so clients re-authorize with the union of scopes.</li>
      </ul>
    </div>
    <div class="card">
      <h3>3-Step Terminal Verification</h3>
      <p class="small">Test with <code>POST</code> (not <code>HEAD</code>, which many Streamable HTTP MCP servers reject with <code>405</code> before checking auth):</p>
      <pre class="code-out"># 1. Send POST initialize and inspect 401 WWW-Authenticate header
curl -sS -i -X POST https://mcp.example.com/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}' \
  | grep -iE '^(HTTP/|www-authenticate:)'

# 2. Fetch RFC 9728 Protected Resource Metadata (200 JSON)
curl -sS https://mcp.example.com/.well-known/oauth-protected-resource/mcp

# 3. Fetch Auth Server metadata (RFC 8414 or OIDC fallback for Entra ID)
curl -sS https://auth.example.com/.well-known/oauth-authorization-server
curl -sS https://auth.example.com/.well-known/openid-configuration</pre>
      <p class="small mt-12">Deep protocol reference &amp; gateway matrices: <a href="https://agenticweb.wiki/protocols/oauth-cimd/">agenticweb.wiki/protocols/oauth-cimd/</a>.</p>
    </div>
  </div>
</section>
`;

const AGENTS_MD_BODY = `
<section class="section" id="tool-agents-md">
  <h2>1. Audit Token Tax, Offloadable Rules &amp; Hidden Injection</h2>
  <p class="small">Paste or drop <code>AGENTS.md</code>, <code>CLAUDE.md</code>, <code>.cursorrules</code>, or <code>SKILL.md</code>. Measures Latin &amp; CJK per-turn token burn, flags rules better moved into hooks, and scans for Unicode smuggling, prompt injection, and <code>../</code> escapes.</p>
  <div class="grid-2 mt-16">
    <div class="card">
      <div class="dropzone" id="am-drop">
        <span class="small">Drag &amp; drop a Markdown or rules file here:</span>
        <label class="btn sm" for="am-file">Upload File</label>
        <input type="file" id="am-file" accept=".md,.txt,.cursorrules,text/plain,text/markdown" hidden>
      </div>
      <div class="toolbar">
        <button type="button" class="btn primary" id="am-run">Audit Instructions</button>
        <button type="button" class="btn" id="am-sample">Load Bloated &amp; Poisoned Sample</button>
      </div>
      <label class="field-label" for="am-format">Format</label>
      <select id="am-format">
        <option value="auto">Auto-Detect</option>
        <option value="agents-md">AGENTS.md</option>
        <option value="claude-md">CLAUDE.md</option>
        <option value="skill-md">SKILL.md (agentskills.io)</option>
        <option value="cursorrules">.cursorrules</option>
      </select>
      <label class="field-label" for="am-input">File Content</label>
      <textarea id="am-input" spellcheck="false"></textarea>
    </div>
    <div class="card">
      <h3>Context Budget &amp; Safety Report</h3>
      <div id="am-output" role="status" aria-live="polite"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Cross-Harness Converter</h2>
  <div class="grid-2 mt-14">
    <div class="card">
      <label class="field-label" for="am-conv-target">Target Format</label>
      <select id="am-conv-target">
        <option value="skill-md">SKILL.md (with YAML frontmatter)</option>
        <option value="agents-md">Canonical AGENTS.md</option>
        <option value="claude-md-shim">Thin CLAUDE.md shim pointing to AGENTS.md</option>
      </select>
      <label class="field-label" for="am-conv-name">Skill Slug (for SKILL.md)</label>
      <input type="text" id="am-conv-name" value="repo-workflow">
      <div class="toolbar mt-14">
        <button type="button" class="btn primary sm" id="am-conv-copy">Copy Converted Output</button>
      </div>
    </div>
    <div class="card">
      <pre class="code-out" id="am-conv-out"></pre>
    </div>
  </div>
</section>

<section class="section ref-guide" id="guide-agents-md">
  <h2>Keeping <code>AGENTS.md</code>, <code>CLAUDE.md</code> &amp; <code>SKILL.md</code> Lean &amp; Safe</h2>
  <p>Root instruction files are loaded into session context at startup and carried across turns. As a practical budget heuristic, once a root file grows past ~1,500 tokens (~150 lines) or ~50–60 bullet rules, models burn context upfront and reliability on middle directives drops.</p>
  <div class="grid-2 mt-14">
    <div class="card">
      <h3>What Belongs Where (Progressive Disclosure)</h3>
      <ul class="ref-list">
        <li><strong>Move mechanical style rules to hooks &amp; linters:</strong> Indentation, quotes, trailing commas, unused vars, and <code>npm test</code> gates belong in Prettier, Ruff, ESLint, or git pre-commit hooks — not repeated in prose.</li>
        <li><strong>Keep root <code>AGENTS.md</code> / <code>CLAUDE.md</code> architectural:</strong> Build commands, directory map, hard safety invariants, and pointers to task-specific <code>SKILL.md</code> files loaded only on demand.</li>
        <li><strong>Scan untrusted repo instructions:</strong> Hidden zero-width/bidi Unicode characters, HTML comment overrides, and parent-directory escapes like <code>cd ../.ssh</code> or <code>../../../.env</code> are common prompt-injection vectors.</li>
      </ul>
    </div>
    <div class="card">
      <h3>Exact <code>SKILL.md</code> Frontmatter Rules (agentskills.io)</h3>
      <ul class="ref-list">
        <li><strong>Delimiter at byte 0:</strong> Must start immediately with <code>---</code> (no leading blank lines) and close with <code>---</code> before the Markdown body.</li>
        <li><strong><code>name</code>:</strong> 1–64 chars, lowercase alphanumeric + single hyphens only — no leading/trailing hyphens (<code>pdf-</code>), no consecutive hyphens (<code>pdf--processing</code>), and must match the parent directory name.</li>
        <li><strong><code>description</code> &amp; <code>compatibility</code>:</strong> Required <code>description</code> &le; 1,024 chars (loaded upfront so agents decide when to activate the skill); optional <code>compatibility</code> &le; 500 chars.</li>
        <li><strong>Body budget:</strong> Keep <code>SKILL.md</code> &le; 500 lines / ~5,000 tokens and put large schemas or examples in sibling reference files.</li>
      </ul>
    </div>
  </div>
</section>
`;

const ARD_BODY = `
<section class="section" id="tool-ard">
  <h2>1. Validate ARD v0.91 + Legacy <code>ai-catalog.json</code> Migrator</h2>
  <p class="small">Aligned 1:1 with Chrome Lighthouse 13.7 (<code>ard-schema</code> + <code>ard-entry.schema.json</code>). Upgrades legacy AI Catalog manifests while preserving custom fields, flattening nested <code>collections</code>, and keeping existing queries.</p>
  <div class="grid-2 mt-16">
    <div class="card">
      <div class="dropzone" id="ard-drop">
        <span class="small">Drop an <code>ard.json</code> or legacy <code>ai-catalog.json</code> file:</span>
        <label class="btn sm" for="ard-file">Upload JSON</label>
        <input type="file" id="ard-file" accept=".json,application/json" hidden>
      </div>
      <div class="toolbar">
        <button type="button" class="btn primary" id="ard-run">Validate ARD v0.91</button>
        <button type="button" class="btn" id="ard-migrate">Migrate to ARD v0.91</button>
        <button type="button" class="btn" id="ard-sample">Load Legacy Sample</button>
      </div>
      <label class="field-label" for="ard-input">Manifest JSON</label>
      <textarea id="ard-input" spellcheck="false"></textarea>
    </div>
    <div class="card">
      <h3>Conformance Result</h3>
      <div id="ard-output" role="status" aria-live="polite"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Migrated ARD v0.91 Output &amp; Live Ecosystem Trackers</h2>
  <div class="grid-2 mt-14">
    <div class="card">
      <label class="field-label" for="ard-mig-domain">Publisher Domain (for URN normalization)</label>
      <input type="text" id="ard-mig-domain" value="api.acme.example">
      <div id="ard-mig-changes" class="mt-12" role="status" aria-live="polite"></div>
      <div class="toolbar mt-12">
        <button type="button" class="btn primary sm" id="ard-copy">Copy Migrated ard.json</button>
        <button type="button" class="btn sm" data-copy-target="ard-curl">Copy Live curl Test</button>
      </div>
      <pre class="code-out" id="ard-curl">curl -sSI https://YOUR-DOMAIN/.well-known/ard.json | grep -iE '^(HTTP/|content-type:|link:)'</pre>
      <p class="small mt-14">Looking for live web-wide ARD publisher censuses? See <a href="https://neuronto.com/ard-publishers">Neuronto ARD Registry</a>, <a href="https://peskyhumans.ai/">Pesky Humans</a>, and <a href="https://agenticweb.wiki/protocols/ard/">agenticweb.wiki/protocols/ard/</a>.</p>
    </div>
    <div class="card">
      <pre class="code-out" id="ard-mig-out"></pre>
    </div>
  </div>
</section>

<section class="section ref-guide" id="guide-ard-reference">
  <h2>Agentic Resource Discovery (ARD v0.91) Quick Reference</h2>
  <p><strong>Agentic Resource Discovery (ARD v0.91)</strong> defines a manifest at <code>/.well-known/ard.json</code> so Lighthouse 13.7, agent catalogs, and discovery registries can locate your site's MCP servers, A2A agents, and machine-readable APIs without scraping HTML.</p>
  <div class="grid-2 mt-14">
    <div class="card">
      <h3>Required Fields &amp; Lighthouse Score <code>1.0</code> Rules</h3>
      <ul class="ref-list">
        <li><strong>Top-level structure:</strong> ARD v0.91 requires a root <code>entries</code> array. Top-level <code>host</code> and <code>specVersion: "1.0"</code> are ignored by ARD v0.91 (zero Lighthouse penalty) and are optional unless you also want dual AI Catalog 1.0 compatibility.</li>
        <li><strong>Exact path &amp; headers:</strong> Serve <code>/.well-known/ard.json</code> with <code>Content-Type: application/ard+json; charset=utf-8</code> and <code>Access-Control-Allow-Origin: *</code>, and advertise <code>Link: &lt;/.well-known/ard.json&gt;; rel="ard"</code>. (Adding <code>Agentmap:</code> to <code>robots.txt</code> is supported in Lighthouse 13.7.0+, but triggers an SEO warning in older Lighthouse.)</li>
        <li><strong>Domain-anchored <code>identifier</code>:</strong> Every entry must use <code>urn:air:&lt;publisher&gt;:&lt;name&gt;[:&lt;kind&gt;]</code> (legacy <code>urn:ai:</code> or <code>id</code> fails validation).</li>
        <li><strong>Value-or-Reference rule:</strong> Provide <em>either</em> <code>url</code> (RFC 3986 URI) <em>or</em> inline <code>data</code> (JSON object) — never both and never neither.</li>
        <li><strong>Media type &amp; queries (score <code>1.0</code> vs. <code>0.9</code>):</strong> Use ARD-recognized media types (<code>application/mcp-server-card+json</code>, <code>application/json</code>, <code>application/openapi+json</code>) and 2–5 <code>representativeQueries</code> per entry. Using <code>text/html</code> or omitting queries drops Lighthouse from <code>1.0</code> to <code>0.9</code>.</li>
        <li><strong>If you have no agent tools yet:</strong> Either return a real <code>HTTP 404</code> (Lighthouse marks <code>ard-schema</code> as <code>Not Applicable</code> with zero penalty) or serve a minimal <code>{"entries": []}</code> manifest.</li>
      </ul>
    </div>
    <div class="card">
      <h3>Minimal Valid <code>/.well-known/ard.json</code> Examples</h3>
      <label class="field-label">1. Active MCP Entry (ARD v0.91 + Optional Dual AI Catalog 1.0 Header; Scores 1.0)</label>
      <pre class="code-out">{
  "specVersion": "1.0",
  "host": {
    "displayName": "Acme API",
    "identifier": "did:web:acme.dev",
    "documentationUrl": "https://acme.dev/"
  },
  "entries": [
    {
      "@context": "https://agenticresourcediscovery.org/context/v1",
      "identifier": "urn:air:acme.dev:server:mcp",
      "displayName": "Acme MCP Server",
      "type": "application/mcp-server-card+json",
      "url": "https://acme.dev/.well-known/mcp/server-card.json",
      "representativeQueries": [
        "Connect to Acme API over MCP",
        "List available Acme tools for AI agents"
      ]
    }
  ]
}</pre>
      <label class="field-label">2. Minimal Empty ARD v0.91 Manifest (Or Return Real HTTP 404)</label>
      <pre class="code-out">{
  "entries": []
}</pre>
    </div>
  </div>
</section>
`;

// All titles <= 60 chars, all descriptions <= 155 chars
const PAGES = [
  {
    route: "/",
    outFile: "index.html",
    title: "Agentic Resources — Free Agentic Web & Lighthouse Tools",
    description: "Six browser-local tools for Chrome Lighthouse Agentic Browsing, AI robots.txt, MCP OAuth, AGENTS.md linting, ARD v0.91, and .well-known ZIP stacks.",
    eyebrow: "Agentic Web Problem-Solving Workbench",
    heading: "Fix, lint, and generate agent-ready website files.",
    lede: "Six deterministic, zero-upload developer tools for Chrome Lighthouse Agentic Browsing, AI robots.txt, MCP OAuth 2.1, AGENTS.md/SKILL.md, ARD v0.91, and .well-known stack ZIP bundles.",
    bodyHtml: HOME_BODY,
    specLink: "https://agenticweb.wiki/",
    specLabel: "Browse 132+ Specs on agenticweb.wiki",
  },
  {
    route: "/lighthouse-agentic-browsing/",
    outFile: "lighthouse-agentic-browsing/index.html",
    title: "Lighthouse Agentic Browsing Debugger — Agentic Resources",
    description: "Drop a Lighthouse 13.7 JSON report locally to diagnose all 7 Agentic Browsing audits and fix ai-catalog.json SPA soft-404 errors.",
    eyebrow: "Chrome Lighthouse 13.7 · PageSpeed Insights",
    heading: "Lighthouse Agentic Browsing Fixer & Soft-404 Recipes",
    lede: "Diagnose all 7 Agentic Browsing audits locally from your Lighthouse JSON and copy exact Cloudflare, Vercel, Next.js, Netlify, Nginx, or WordPress configs to kill 200 OK HTML soft-404s.",
    bodyHtml: LIGHTHOUSE_BODY,
    specLink: "https://agenticweb.wiki/protocols/ard/",
    specLabel: "ARD & Discovery Specs on agenticweb.wiki",
  },
  {
    route: "/robots-ai/",
    outFile: "robots-ai/index.html",
    title: "AI robots.txt Simulator — Agentic Resources",
    description: "Simulate exact RFC 9309 rules across 24 AI bots, spot Cloudflare Managed blocks, and generate Content-Signal + Agentmap robots.txt.",
    eyebrow: "RFC 9309 · Content-Signal · Agentmap",
    heading: "AI Crawler robots.txt Simulator & Policy Builder",
    lede: "Stop guessing which AI search vs training crawlers your robots.txt actually blocks. Simulate RFC 9309 precedence locally and catch silent Cloudflare overrides.",
    bodyHtml: ROBOTS_BODY,
    specLink: "https://agenticweb.wiki/protocols/ai-crawler-tokens-robots/",
    specLabel: "AI Crawler Tokens Spec on agenticweb.wiki",
  },
  {
    route: "/mcp-oauth/",
    outFile: "mcp-oauth/index.html",
    title: "MCP OAuth & RFC 9728 Debugger — Agentic Resources",
    description: "Validate MCP OAuth 2.1 Protected Resource Metadata (RFC 9728), RFC 8414, 401/403 WWW-Authenticate headers, and SEP-991 CIMD locally.",
    eyebrow: "MCP OAuth 2.1 · RFC 9728 · SEP-991 CIMD",
    heading: "MCP OAuth & RFC 9728 Discovery Debugger",
    lede: "Catch missing resource indicators, unsafe query-param bearer methods, missing PKCE S256, 403 insufficient_scope step-up issues, and CIMD spoofing traps locally.",
    bodyHtml: MCP_OAUTH_BODY,
    specLink: "https://agenticweb.wiki/protocols/oauth-cimd/",
    specLabel: "OAuth CIMD & MCP Auth on agenticweb.wiki",
  },
  {
    route: "/agents-md/",
    outFile: "agents-md/index.html",
    title: "AGENTS.md & SKILL.md Linter — Agentic Resources",
    description: "Audit Latin & CJK token burn in AGENTS.md, CLAUDE.md, and SKILL.md, flag offloadable hook rules, detect prompt injection, and convert formats.",
    eyebrow: "Coding-Agent Harnesses · Context Hygiene",
    heading: "AGENTS.md & SKILL.md Bloat Linter & Converter",
    lede: "Keep root repo instructions lean, move deterministic style rules into hooks, scan for hidden Unicode/prompt-injection or ../ path escapes, and convert cleanly across harnesses.",
    bodyHtml: AGENTS_MD_BODY,
    specLink: "https://agenticweb.wiki/protocols/agents-md/",
    specLabel: "AGENTS.md & SKILL.md Specs on agenticweb.wiki",
  },
  {
    route: "/ard/",
    outFile: "ard/index.html",
    title: "ARD v0.91 Validator & Migrator — Agentic Resources",
    description: "Validate /.well-known/ard.json with Chrome Lighthouse 13.7 parity and migrate legacy ai-catalog.json files locally.",
    eyebrow: "ARD v0.91 · IETF DAWN · application/ard+json",
    heading: "Agentic Resource Discovery (ARD v0.91) Validator & Migrator",
    lede: "Validate domain-anchored urn:air: identifiers, media types, and representativeQueries with Lighthouse parity—or upgrade legacy ai-catalog.json files while preserving custom fields.",
    bodyHtml: ARD_BODY,
    specLink: "https://agenticweb.wiki/protocols/ard/",
    specLabel: "Full ARD Protocol Reference on agenticweb.wiki",
  },
];

// Clean & rebuild dist/
fs.rmSync(DIST, { recursive: true, force: true });
ensureDir(DIST);

for (const p of PAGES) {
  writeOut(p.outFile, layout(p));
}

// Build rich, structured Markdown twins for both direct */index.md links and Accept: text/markdown negotiation
const PAGE_MD_DETAILS = {
  "/": [
    "## Available Browser-Local Tools (6 Interactive Tools + 7 Read-Only WebMCP Tools)",
    "All validators and generators execute 100% locally in your browser with zero form-data uploads and zero custom backend APIs. On WebMCP-capable browsers (`document.modelContext` / `navigator.modelContext`), every engine is registered as a read-only tool (`readOnlyHint: true`).",
    "",
    "1. **All-in-One `.well-known/` Stack ZIP Builder** (`https://agenticresources.dev/#tool-bundle` · WebMCP: `generate_well_known_stack`): Generates `.well-known/ard.json`, `.well-known/ai-catalog.json`, `.well-known/api-catalog`, opt-in SEP-2127 MCP Server Card, opt-in A2A Agent Card, `llms.txt`, `AGENTS.md`, `robots.txt` (`Content-Signal` + `Agentmap`), and Cloudflare `_headers` or `vercel.json` as a real ZIP with UTC DOS timestamps.",
    "2. **Lighthouse Agentic Browsing Fixer** (`https://agenticresources.dev/lighthouse-agentic-browsing/` · WebMCP: `diagnose_lighthouse_agentic`): Parses Chrome Lighthouse 13.7 JSON reports locally across all 7 Agentic Browsing audits and generates exact SPA soft-404 fix recipes for Cloudflare, Vercel, Next.js, Netlify, Nginx, and WordPress/Apache.",
    "3. **AI Bot `robots.txt` Simulator & Policy Builder** (`https://agenticresources.dev/robots-ai/` · WebMCP: `simulate_ai_robots_txt`): Simulates RFC 9309 longest-match precedence across 24 AI bots (Training, AI Search, and Live User Fetchers), flags silent Cloudflare Managed `robots.txt` overrides, and builds `Content-Signal` + `Agentmap` policies.",
    "4. **MCP OAuth & RFC 9728 Debugger** (`https://agenticresources.dev/mcp-oauth/` · WebMCP: `validate_mcp_oauth_metadata`): Pre-flight checks RFC 9728 Protected Resource Metadata, RFC 8414 / OIDC Authorization Server Metadata (PKCE S256), HTTP 401/403 `WWW-Authenticate` step-up headers, and SEP-991 CIMD client documents.",
    "5. **AGENTS.md / SKILL.md Bloat Linter & Converter** (`https://agenticresources.dev/agents-md/` · WebMCP: `lint_agent_instructions`): Measures Latin & CJK upfront context token burn, flags deterministic style rules better moved to hooks/linters, scans for hidden Unicode/prompt-injection or `../` traversal escapes, and converts between `AGENTS.md`, `CLAUDE.md`, and `SKILL.md`.",
    "6. **ARD v0.91 Validator & `ai-catalog.json` Migrator** (`https://agenticresources.dev/ard/` · WebMCP: `validate_ard_manifest`, `migrate_ai_catalog_to_ard`): Validates `/.well-known/ard.json` with Chrome Lighthouse 13.7 scoring parity and upgrades legacy `ai-catalog.json` manifests while preserving custom fields.",
  ],
  "/lighthouse-agentic-browsing/": [
    "## What This Tool Diagnoses (Chrome Lighthouse 13.7 Agentic Browsing)",
    "- **WebMCP tool name:** `diagnose_lighthouse_agentic({ report_json })` (read-only).",
    "- **Audits parsed:** `agent-accessibility-tree`, `cumulative-layout-shift`, `webmcp-form-coverage`, `webmcp-schema-validity`, `webmcp-registered-tools` (informational), `llms-txt`, and `ard-schema`.",
    "- **Real LHR structure support:** Extracts `details.items` rows (`{ element, issue, severity }` for `ard-schema`; `{ message }` for `llms-txt`), calculates the exact scored pass fraction, and detects `200 OK` HTML SPA soft-404 traps and `429` WAF blocks.",
    "",
    "## Copy-Paste Soft-404 & MIME-Type Recipes Included",
    "- **Cloudflare Pages / Workers Assets** (`_headers` + `wrangler.jsonc` `not_found_handling`)",
    "- **Vercel** (`vercel.json` filesystem-first routing + explicit 404 rule)",
    "- **Next.js App Router** (`next.config.mjs` headers + middleware matcher exclusion)",
    "- **Netlify** (`netlify.toml` headers + 404 redirects before SPA fallback)",
    "- **Nginx** (`types { }` + `default_type application/ard+json` + `try_files $uri =404`)",
    "- **WordPress / Apache** (`.htaccess` rewrite guard + `ForceType application/ard+json`)",
    "- **Spec authority:** https://agenticweb.wiki/protocols/ard/",
  ],
  "/robots-ai/": [
    "## What This Tool Simulates & Generates",
    "- **WebMCP tool name:** `simulate_ai_robots_txt({ robots_txt, path })` (read-only).",
    "- **24 AI bots grouped by role:** AI Search (`OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `Googlebot`, `Bingbot`, `Applebot`, `ExaBot`, `ParallelBot`, `Cloudflare-AI-Search`), Live User Fetchers (`ChatGPT-User`, `Claude-User`, `Perplexity-User`, `Meta-ExternalFetcher`), and AI Training (`GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `CCBot`, `Bytespider`, `Amazonbot`, `Meta-ExternalAgent`, etc.).",
    "- **Exact RFC 9309 semantics:** Exact product-token matching (`Claude` does not match `ClaudeBot`), longest-path-prefix wins, allow-beats-disallow on ties, single percent-decoding, and ReDoS-safe `O(n*m)` wildcard matching.",
    "- **Cloudflare trap detection:** Detects `# BEGIN Cloudflare Managed content` blocks that silently override custom `robots.txt` policies.",
    "- **Policy builder:** Generates clean `robots.txt` with `Content-Signal` directives, `Agentmap`, and `Sitemap`.",
    "- **Spec authority:** https://agenticweb.wiki/protocols/ai-crawler-tokens-robots/",
  ],
  "/mcp-oauth/": [
    "## What This Tool Validates & Generates",
    "- **WebMCP tool name:** `validate_mcp_oauth_metadata({ input, mode })` (read-only; `mode`: `auto`, `prm`, `as`, `www-authenticate`, `cimd`).",
    "- **RFC 9728 Protected Resource Metadata (`/.well-known/oauth-protected-resource`):** Verifies HTTPS `resource` URI, path-scoped discovery, `authorization_servers`, and flags unsafe query-parameter `bearer_methods_supported`.",
    "- **RFC 8414 / OIDC Authorization Server Metadata:** Verifies `code_challenge_methods_supported` includes `S256` (PKCE), HTTPS endpoints, and flags weak token endpoint auth methods.",
    "- **HTTP 401 & 403 `WWW-Authenticate` headers:** Accepts raw header values or full HTTP/1.1 & HTTP/2 response blocks; validates `resource_metadata` URL and MCP `2026-07-28` `403 insufficient_scope` step-up challenges.",
    "- **SEP-991 CIMD (Client ID Metadata Documents):** Validates HTTPS `client_id` URLs, redirect URI allowlists (rejects `ws:`, `javascript:`, dot-segment escapes), and flags unsafe `client_secret` usage.",
    "- **Spec authority:** https://agenticweb.wiki/protocols/oauth-cimd/",
  ],
  "/agents-md/": [
    "## What This Tool Audits & Converts",
    "- **WebMCP tool name:** `lint_agent_instructions({ content, format })` (read-only; `format`: `auto`, `agents-md`, `claude-md`, `skill-md`).",
    "- **Upfront context token burn:** Estimates Latin and CJK token count loaded on every coding-agent turn and flags bloated root files.",
    "- **Hook/linter offloading:** Flags deterministic formatting/linting rules better enforced via automated hooks or linters than prose.",
    "- **Prompt-injection & path-escape scanner:** Detects hidden zero-width/bidi Unicode characters (without false-positiving legitimate Persian ZWNJ), instruction-override patterns, and unsafe `../` traversal escapes.",
    "- **Cross-harness converter:** Converts cleanly between `AGENTS.md`, `CLAUDE.md`, and YAML-frontmatter `SKILL.md`.",
    "- **Spec authority:** https://agenticweb.wiki/protocols/agents-md/",
  ],
  "/ard/": [
    "## What This Tool Validates & Migrates",
    "- **WebMCP tool names:** `validate_ard_manifest({ manifest_json })` and `migrate_ai_catalog_to_ard({ legacy_json, fallback_domain })` (both read-only).",
    "- **ARD v0.91 validation with Chrome Lighthouse 13.7 parity:** Validates `host` (`displayName`, `did:web:` `identifier`, `documentationUrl`), domain-anchored `urn:air:<domain>:...` entry identifiers, standard ARD media types (`application/mcp-server-card+json`, `application/a2a-agent-card+json`, `application/json`, `application/ai-catalog+json`, etc.), and `representativeQueries` (reporting exact `1.0` / `0.9` / `0.0` Lighthouse scores).",
    "- **Dual compatibility note:** Top-level `specVersion: \"1.0\"` is ignored by ARD v0.91 (zero Lighthouse penalty) and retained when dual AI Catalog 1.0 compatibility is desired.",
    "- **Legacy `ai-catalog.json` migrator:** Upgrades legacy `/.well-known/ai-catalog.json` manifests to ARD v0.91 structure while preserving custom fields and explicitly reporting any normalized or skipped items.",
    "- **Spec authority:** https://agenticweb.wiki/protocols/ard/",
  ],
};

for (const p of PAGES) {
  const mdPath = p.outFile.replace(/index\.html$/, "index.md");
  const canonical = `${BASE}${p.route}`;
  const details = (PAGE_MD_DETAILS[p.route] || []).join("\n");
  writeOut(mdPath, `---
title: "${p.title.replace(/"/g, '\\"')}"
canonical: "${canonical}"
markdown_url: "${BASE}/${mdPath}"
description: "${p.description.replace(/"/g, '\\"')}"
execution: "browser-local"
webmcp: "read-only (document.modelContext || navigator.modelContext)"
ard: "${BASE}/.well-known/ard.json"
api_catalog: "${BASE}/.well-known/api-catalog"
tools_catalog: "${BASE}/tools.json"
search_for_agents: "${BASE}/.well-known/search?q={query}"
mcp_companion: "https://agenticweb.wiki/mcp"
---

# ${p.heading}

> ${p.lede}

${details}

## Machine-Readable Endpoints
- Direct Markdown Twin: ${BASE}/${mdPath}
- Tool Catalog JSON: ${BASE}/tools.json
- ARD Manifest: ${BASE}/.well-known/ard.json
- RFC 9727 API Catalog: ${BASE}/.well-known/api-catalog
- Cloudflare Search for Agents: ${BASE}/.well-known/search?q={query}
- llms.txt: ${BASE}/llms.txt
- AGENTS.md: ${BASE}/AGENTS.md
- Security Contact: ${BASE}/.well-known/security.txt
- Programmatic MCP Companion: https://agenticweb.wiki/mcp (docs: https://agenticweb.wiki/connect/)
`);
}

// Clean 404 page: noindex, no canonical, no SoftwareApplication JSON-LD
writeOut("404.html", layout({
  route: "/404",
  title: "404 Not Found — Agentic Resources",
  description: "Page not found on agenticresources.dev. Missing .well-known paths return real HTTP 404.",
  eyebrow: "HTTP 404",
  heading: "Not Found",
  lede: "This route does not exist on agenticresources.dev. Missing /.well-known/* files intentionally return HTTP 404 so Chrome Lighthouse does not misread HTML as JSON.",
  bodyHtml: `<section class="section"><a class="btn primary" href="/">Back to Workbench →</a></section>`,
  isErrorPage: true,
}));

// Copy static CSS, UI controller, OG PNG, and pure ESM engine modules into dist/assets/
writeOut("assets/style.css", fs.readFileSync(path.join(ROOT, "static/style.css"), "utf8"));
writeOut("assets/ui.js", fs.readFileSync(path.join(ROOT, "static/ui.js"), "utf8"));
copyOut("static/og.png", "assets/og.png");
copyOut("static/favicon.ico", "favicon.ico");
copyOut("static/favicon.png", "assets/favicon.png");
copyOut("static/apple-touch-icon.png", "assets/apple-touch-icon.png");
for (const f of fs.readdirSync(path.join(ROOT, "src/engine"))) {
  if (f.endsWith(".js")) {
    writeOut(`assets/engine/${f}`, fs.readFileSync(path.join(ROOT, "src/engine", f), "utf8"));
  }
}

const TODAY = new Date().toISOString().slice(0, 10);

const WEBMCP_TOOL_NAMES = [
  "diagnose_lighthouse_agentic",
  "simulate_ai_robots_txt",
  "validate_mcp_oauth_metadata",
  "lint_agent_instructions",
  "validate_ard_manifest",
  "migrate_ai_catalog_to_ard",
  "generate_well_known_stack",
];

// Machine-readable catalog of agenticresources.dev's own 6 browser-local tools (type: application/json -> Lighthouse 1.0!)
const TOOLS_CATALOG = JSON.stringify({
  name: "agenticresources.dev",
  description: "Browser-local developer workbench for the Agentic Web with read-only WebMCP tool registration.",
  updatedAt: `${TODAY}T00:00:00Z`,
  tools: PAGES.map((p) => ({
    id: p.route === "/" ? "stack-builder" : p.route.replace(/^\/|\/$/g, ""),
    title: p.title,
    url: `${BASE}${p.route}`,
    markdownUrl: `${BASE}/${p.outFile.replace(/index\.html$/, "index.md")}`,
    description: p.description,
    execution: "browser-local",
  })),
  webmcp: {
    surface: "document.modelContext || navigator.modelContext",
    readOnly: true,
    tools: WEBMCP_TOOL_NAMES,
  },
  searchForAgents: `${BASE}/.well-known/search?q={query}`,
  mcpCompanion: "https://agenticweb.wiki/mcp",
}, null, 2) + "\n";

writeOut("tools.json", TOOLS_CATALOG);

// Self-hosted ARD manifest: lists BOTH agenticresources.dev's tools (/tools.json) AND agenticweb.wiki, scoring literal 1.0 in Lighthouse!
const ARD_MANIFEST = JSON.stringify({
  specVersion: "1.0",
  host: {
    displayName: "Agentic Resources — Agentic Web Developer Workbench",
    identifier: "did:web:agenticresources.dev",
    documentationUrl: `${BASE}/`,
  },
  entries: [
    {
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: "urn:air:agenticresources.dev:tools:catalog",
      displayName: "Agentic Resources Browser-Local Workbench Catalog",
      type: "application/json",
      url: `${BASE}/tools.json`,
      description: "Structured catalog of 6 browser-local tools and 7 read-only WebMCP browser tools (document.modelContext) on agenticresources.dev: Lighthouse 13.7 Agentic Browsing fixer, AI robots.txt simulator, MCP OAuth RFC 9728 debugger, AGENTS.md/SKILL.md linter, ARD v0.91 validator/migrator, and .well-known stack ZIP builder.",
      representativeQueries: [
        "Fix Chrome Lighthouse Agentic Browsing ai-catalog.json schema is invalid",
        "Simulate AI bot rules in robots.txt and generate Content-Signal",
        "Validate MCP OAuth RFC 9728, AGENTS.md, and ARD v0.91 manifests",
      ],
      updatedAt: `${TODAY}T00:00:00Z`,
    },
    {
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: "urn:air:agenticresources.dev:mcp:agenticweb-wiki",
      displayName: "AgenticWeb.wiki Read-Only Validation & Spec MCP Server",
      type: "application/mcp-server-card+json",
      url: "https://agenticweb.wiki/.well-known/mcp/server-card.json",
      description: "Programmatic read-only MCP endpoint (https://agenticweb.wiki/mcp) for manifest validation and 132+ agentic web protocol lookups.",
      representativeQueries: [
        "Validate an ARD, MCP Server Card, or A2A Agent Card over MCP",
        "Look up agentic web protocol specifications via MCP",
      ],
      updatedAt: `${TODAY}T00:00:00Z`,
    },
    {
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: "urn:air:agenticresources.dev:catalog:agenticweb-wiki",
      displayName: "AgenticWeb.wiki Protocol Directory & Discovery Catalog",
      type: "application/ai-catalog+json",
      url: "https://agenticweb.wiki/.well-known/ard.json",
      description: "Companion ARD catalog for agenticweb.wiki covering 132+ agentic web standards, comparisons, and validation schemas.",
      representativeQueries: [
        "List agentic web protocol endpoints on agenticweb.wiki",
        "Discover agentic web tools and validation resources",
      ],
      updatedAt: `${TODAY}T00:00:00Z`,
    },
  ],
}, null, 2) + "\n";

writeOut(".well-known/ard.json", ARD_MANIFEST);
writeOut(".well-known/ai-catalog.json", ARD_MANIFEST);

// RFC 9727 API Catalog (application/linkset+json)
const API_CATALOG = JSON.stringify({
  linkset: [
    {
      anchor: `${BASE}/tools.json`,
      "service-desc": [
        { href: `${BASE}/tools.json`, type: "application/json", title: "Browser-local workbench and 7 read-only WebMCP tools" },
      ],
      "service-doc": [
        { href: `${BASE}/llms.txt`, type: "text/markdown" },
      ],
      describedby: [
        { href: `${BASE}/.well-known/ard.json`, type: "application/ard+json" },
      ],
    },
    {
      anchor: "https://agenticweb.wiki/mcp",
      "service-desc": [
        { href: "https://agenticweb.wiki/.well-known/mcp/server-card.json", type: "application/mcp-server-card+json" },
      ],
      "service-doc": [
        { href: "https://agenticweb.wiki/connect/", type: "text/html" },
      ],
    },
  ],
}, null, 2) + "\n";

writeOut(".well-known/api-catalog", API_CATALOG);

writeOut(".well-known/security.txt", `Contact: mailto:security@agenticweb.wiki
Expires: 2027-12-11T00:00:00.000Z
Preferred-Languages: en
Canonical: ${BASE}/.well-known/security.txt
Policy: https://agenticweb.wiki/security/
`);

writeOut("AGENTS.md", `# agenticresources.dev — Agent Instructions

## Scope
- Browser-local static developer workbench: all 6 interactive tools run 100% in the browser with zero form-data uploads and zero custom backend APIs.
- Read-only site search is provided at the edge by Cloudflare Search for Agents (\`GET ${BASE}/.well-known/search?q={query}\`, advertised via \`<meta name="agent:*">\`).
- On WebMCP-capable browsers (\`document.modelContext\` / \`navigator.modelContext\`), 7 strictly read-only tools (\`readOnlyHint: true\`, \`untrustedContentHint: true\`) are registered locally within the same-origin tab.
- Programmatic read-only MCP endpoint and 132+ protocol specs live on companion site: https://agenticweb.wiki/mcp

## Discovery & Machine Endpoints
- Tool catalog JSON: ${BASE}/tools.json
- ARD manifest (\`application/ard+json\`): ${BASE}/.well-known/ard.json
- RFC 9727 API catalog (\`application/linkset+json\`): ${BASE}/.well-known/api-catalog
- Cloudflare Search for Agents: ${BASE}/.well-known/search?q={query}
- Markdown index: ${BASE}/llms.txt
- Direct Markdown twins: ${BASE}/index.md (and \`/<tool>/index.md\`, or send \`Accept: text/markdown\`)
- Security contact: ${BASE}/.well-known/security.txt

## Verification Rules
- Use WebMCP in browser sessions or \`https://agenticweb.wiki/mcp\` (\`validate_manifest\`, \`define\`, \`get\`, \`compare\`) for automated CLI/IDE validation.
- Direct humans to \`${BASE}/\` for zero-upload browser-local linting and \`.well-known/\` ZIP generation.
`);

writeOut("llms.txt", `# Agentic Resources (agenticresources.dev)

> Browser-local problem-solving workbench for the Agentic Web — zero form-data uploads, read-only WebMCP browser tools, Cloudflare Search for Agents at /.well-known/search, and companion to agenticweb.wiki/mcp.

## Interactive Tools
- [All-in-One .well-known Stack ZIP Builder](${BASE}/): Generate SEP-2127 MCP Server Cards, A2A Agent Cards, ARD manifests, RFC 9727 api-catalog, AGENTS.md, llms.txt, robots.txt, and host headers.
- [Lighthouse Agentic Browsing Fixer](${BASE}/lighthouse-agentic-browsing/): Parse Chrome Lighthouse 13.7 JSON reports locally and generate SPA soft-404 fix configs for Cloudflare, Vercel, Next.js, Netlify, Nginx, and WordPress.
- [AI Bot robots.txt Simulator](${BASE}/robots-ai/): RFC 9309 exact-token simulation across 24 AI bots plus Content-Signal and Agentmap generator.
- [MCP OAuth / RFC 9728 Debugger](${BASE}/mcp-oauth/): Pre-flight validator for OAuth 2.1 Protected Resource Metadata, RFC 8414, 401/403 WWW-Authenticate headers, and SEP-991 CIMD documents.
- [AGENTS.md & SKILL.md Bloat Linter](${BASE}/agents-md/): Measure Latin & CJK upfront context token burn, flag offloadable linter rules, detect hidden Unicode/prompt injection, and convert formats.
- [ARD v0.91 Validator & Migrator](${BASE}/ard/): Validate ARD v0.91 conformance with Lighthouse parity and upgrade legacy ai-catalog.json manifests while preserving custom fields.
- [Machine-Readable Tool Catalog](${BASE}/tools.json): JSON list of all 6 browser-local tools and 7 read-only WebMCP tool names.
- [RFC 9727 API Catalog](${BASE}/.well-known/api-catalog): Linkset index for agenticresources.dev and companion MCP endpoints.
- [Cloudflare Search for Agents](${BASE}/.well-known/search): Read-only Markdown site search endpoint served at the Cloudflare edge.
- [Agent Instructions (AGENTS.md)](${BASE}/AGENTS.md): Concise machine-oriented orientation for coding agents.
- [Security Policy (security.txt)](${BASE}/.well-known/security.txt): RFC 9116 vulnerability disclosure contact.

## Spec Authority & Programmatic MCP
- [AgenticWeb.wiki Encyclopedia](https://agenticweb.wiki/): Primary-source specifications, comparisons, and ecosystem analytics across 132+ protocols.
- [AgenticWeb.wiki MCP Server](https://agenticweb.wiki/connect/): Programmatic read-only MCP endpoint at https://agenticweb.wiki/mcp.
`);

writeOut("robots.txt", `# agenticresources.dev — Open AI Search, Live Fetch, and Training Policy
User-agent: OAI-SearchBot
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: ChatGPT-User
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: GPTBot
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: Claude-SearchBot
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: Claude-User
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: ClaudeBot
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: PerplexityBot
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: Perplexity-User
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: Google-Extended
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: Applebot-Extended
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: Cloudflare-AI-Search
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-agent: *
Allow: /
Content-Signal: ai-train=yes, search=yes, ai-input=yes

Agentmap: ${BASE}/.well-known/ard.json
Sitemap: ${BASE}/sitemap.xml
`);

const sitemapUrls = PAGES.map((p) => `  <url><loc>${BASE}${p.route}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n");
writeOut("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls}
</urlset>
`);

console.log(`Built ${PAGES.length} tool pages + 404 + tools.json + manifests into ${DIST}`);
