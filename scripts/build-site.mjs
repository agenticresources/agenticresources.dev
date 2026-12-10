#!/usr/bin/env node
/**
 * Deterministic static site builder for agenticresources.dev.
 * Outputs dist/ ready for Cloudflare Workers Assets.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const BASE = "https://agenticresources.dev";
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

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function layout({ route, title, description, eyebrow, heading, lede, bodyHtml, specLink, specLabel }) {
  const canonical = `${BASE}${route}`;
  const navHtml = NAV_ITEMS.map((item) => {
    const cur = item.href === route ? ' aria-current="page"' : "";
    return `<a href="${item.href}"${cur}>${esc(item.label)}</a>`;
  }).join("");

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: title,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web Browser",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    url: canonical,
    description,
    publisher: { "@type": "Organization", name: "Belgravia Labs", url: "https://agenticweb.wiki/" },
  });

  const authorityHtml = specLink
    ? `<div class="authority-box">
        <div>
          <strong>Spec Authority &amp; Agent MCP</strong>
          <p class="small">Need the full primary-source specification, adoption analytics, or automated CLI/IDE validation?</p>
        </div>
        <div class="toolbar" style="margin:0">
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
<link rel="canonical" href="${esc(canonical)}">
<link rel="ard" href="${BASE}/.well-known/ard.json">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:site_name" content="Agentic Resources">
<meta name="theme-color" content="#0c0c0b">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%230c0c0b'/%3E%3Ccircle cx='16' cy='16' r='4.5' fill='%23f9f5ef'/%3E%3Ccircle cx='16' cy='16' r='10.5' fill='none' stroke='%23f9f5ef' stroke-width='1.5' stroke-dasharray='2.6 2.6'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/assets/style.css">
<script type="application/ld+json">${jsonLd}</script>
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
      <div class="trust-bar">
        <span class="pill ok">100% Browser-Local · Zero Server Uploads</span>
        <span class="pill">Zero SSRF · Deterministic Rules</span>
        <a class="pill" href="https://agenticweb.wiki/">Encyclopedia &amp; Analytics → agenticweb.wiki</a>
      </div>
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
      <a href="/llms.txt">llms.txt</a>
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

// --- Page Bodies ---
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
        <p>Resolve exact longest-match rules across 20 AI bots (Training vs Search vs Live Fetch) and detect silent Cloudflare blocks.</p>
      </div>
      <span class="pill">Open Simulator →</span>
    </a>
    <a class="tool-card" href="/mcp-oauth/">
      <div>
        <div class="meta">OAuth 2.1 · RFC 9728 · SEP-991</div>
        <h3>MCP OAuth &amp; CIMD Debugger</h3>
        <p>Pre-flight check <code>oauth-protected-resource</code>, <code>WWW-Authenticate</code>, RFC 8414, and CIMD metadata before agents fail auth.</p>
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
        <p>Validate ARD v0.91 conformance locally and 1-click upgrade legacy <code>ai-catalog.json</code> files to <code>ard.json</code>.</p>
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
  <p class="small">Fill in 5 fields once to generate a synchronized, Lighthouse-ready bundle (<code>ard.json</code>, <code>ai-catalog.json</code>, <code>mcp/server-card.json</code>, <code>agent-card.json</code>, <code>llms.txt</code>, <code>robots.txt</code>, and host headers). Built locally in your browser.</p>
  <div class="grid-2" style="margin-top:16px">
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

      <label class="field-label" for="b-mcp">Optional MCP Endpoint URL</label>
      <input type="url" id="b-mcp" value="https://example.com/mcp" placeholder="https://example.com/mcp">

      <div class="checkbox-row">
        <label><input type="checkbox" id="b-train"> Allow AI model training crawlers in robots.txt</label>
      </div>

      <div class="toolbar" style="margin-top:14px">
        <button type="button" class="btn primary" id="b-download">Download Stack ZIP</button>
        <button type="button" class="btn" id="b-copy">Copy Active File</button>
      </div>
    </div>

    <div class="card">
      <div class="tabs" id="b-tabs"></div>
      <pre class="code-out" id="b-preview"></pre>
    </div>
  </div>
</section>
`;

const LIGHTHOUSE_BODY = `
<section class="section" id="tool-lighthouse">
  <h2>1. Drop Your Lighthouse / PageSpeed JSON Report</h2>
  <p class="small">Everything parses locally in your browser (supports Chrome DevTools Lighthouse JSON and PageSpeed Insights API JSON up to 8 MB).</p>
  <div class="grid-2" style="margin-top:16px">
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
      <div id="lh-output"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Fix <code>ai-catalog.json schema is invalid</code> (SPA Soft-404 Recipes)</h2>
  <p class="small">Most failures happen because single-page apps return <code>HTTP 200 text/html</code> (<code>index.html</code>) for missing <code>/.well-known/ard.json</code> or <code>/llms.txt</code> paths. Pick your host for exact config:</p>
  <div class="grid-2" style="margin-top:14px">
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
      <h3 id="lh-recipe-title" style="margin-top:16px"></h3>
      <p id="lh-recipe-summary" class="small" style="margin-bottom:14px"></p>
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
`;

const ROBOTS_BODY = `
<section class="section" id="tool-robots">
  <h2>1. Simulate Effective Rules Across 20 AI Bots (RFC 9309)</h2>
  <p class="small">Evaluates exact RFC 9309 longest-matching user-agent group + longest path match (<code>Allow</code> wins ties) and flags hidden Cloudflare Managed blocks.</p>
  <div class="grid-2" style="margin-top:16px">
    <div class="card">
      <div class="toolbar">
        <button type="button" class="btn primary" id="rb-run">Simulate Rules</button>
        <button type="button" class="btn" id="rb-sample">Load Cloudflare Trap Sample</button>
        <button type="button" class="btn" id="rb-use-gen">Test Generated Below</button>
      </div>
      <label class="field-label" for="rb-path">Test URL Path</label>
      <input type="text" id="rb-path" value="/" placeholder="/docs/getting-started">
      <label class="field-label" for="rb-input">robots.txt Content</label>
      <textarea id="rb-input" spellcheck="false"></textarea>
      <label class="field-label">Fetch Your Live robots.txt Locally</label>
      <div class="toolbar"><button type="button" class="btn sm" data-copy-target="rb-curl">Copy curl Command</button></div>
      <pre class="code-out" id="rb-curl">curl -sS https://YOUR-DOMAIN/robots.txt</pre>
    </div>
    <div class="card">
      <h3>Effective Bot Resolution</h3>
      <div id="rb-output"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Generate Clean AI-Bot <code>robots.txt</code> + <code>Content-Signal</code> + <code>Agentmap:</code></h2>
  <div class="grid-2" style="margin-top:14px">
    <div class="card">
      <label class="field-label" for="rb-gen-domain">Your Domain</label>
      <input type="text" id="rb-gen-domain" value="example.com">
      <div class="checkbox-row">
        <label><input type="checkbox" id="rb-gen-search" checked> Allow AI Search &amp; Citations (OAI-SearchBot, PerplexityBot, Claude-SearchBot)</label>
        <label><input type="checkbox" id="rb-gen-live" checked> Allow Live User Fetchers (ChatGPT-User, Claude-User, Perplexity-User)</label>
        <label><input type="checkbox" id="rb-gen-train"> Allow Model Training Crawlers (GPTBot, ClaudeBot, CCBot, Bytespider)</label>
        <label><input type="checkbox" id="rb-gen-signal" checked> Include Cloudflare <code>Content-Signal</code> header directive</label>
        <label><input type="checkbox" id="rb-gen-agentmap" checked> Include ARD <code>Agentmap:</code> (Lighthouse 13.7+ compatible)</label>
      </div>
      <button type="button" class="btn primary sm" id="rb-gen-copy">Copy Generated robots.txt</button>
    </div>
    <div class="card">
      <pre class="code-out" id="rb-gen-out"></pre>
    </div>
  </div>
</section>
`;

const MCP_OAUTH_BODY = `
<section class="section" id="tool-mcp-oauth">
  <h2>1. Validate MCP OAuth 2.1 / RFC 9728 / CIMD Metadata</h2>
  <p class="small">Paste your <code>/.well-known/oauth-protected-resource</code> (RFC 9728), <code>/.well-known/oauth-authorization-server</code> (RFC 8414), <code>WWW-Authenticate</code> 401 header, or SEP-991 CIMD client metadata JSON.</p>
  <div class="grid-2" style="margin-top:16px">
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
        <option value="www-authenticate">401 WWW-Authenticate Header</option>
      </select>
      <label class="field-label" for="mo-input">Raw Metadata or Header</label>
      <textarea id="mo-input" spellcheck="false"></textarea>
      <label class="field-label">Inspect Your Live MCP Server 401 &amp; Discovery Locally</label>
      <div class="toolbar"><button type="button" class="btn sm" data-copy-target="mo-curl">Copy curl Command</button></div>
      <pre class="code-out" id="mo-curl">curl -sSI https://YOUR-MCP-HOST/mcp | grep -i '^www-authenticate:'
curl -sS https://YOUR-MCP-HOST/.well-known/oauth-protected-resource</pre>
    </div>
    <div class="card">
      <h3>Pre-Flight Diagnosis</h3>
      <div id="mo-output"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Generate Compliant RFC 9728 + 401 Challenge</h2>
  <div class="grid-2" style="margin-top:14px">
    <div class="card">
      <label class="field-label" for="mo-gen-domain">MCP Hostname</label>
      <input type="text" id="mo-gen-domain" value="mcp.example.com">
      <label class="field-label" for="mo-gen-path">MCP Endpoint Path</label>
      <input type="text" id="mo-gen-path" value="/mcp">
      <label class="field-label" for="mo-gen-issuer">OAuth Authorization Server Issuer</label>
      <input type="url" id="mo-gen-issuer" value="https://auth.example.com">
      <div class="toolbar" style="margin-top:14px">
        <button type="button" class="btn primary sm" id="mo-copy-json">Copy RFC 9728 JSON</button>
      </div>
    </div>
    <div class="card">
      <label class="field-label">/.well-known/oauth-protected-resource</label>
      <pre class="code-out" id="mo-gen-json"></pre>
      <label class="field-label">401 Response Header</label>
      <pre class="code-out" id="mo-gen-hdr"></pre>
    </div>
  </div>
</section>
`;

const AGENTS_MD_BODY = `
<section class="section" id="tool-agents-md">
  <h2>1. Audit Token Tax, Offloadable Rules &amp; Hidden Injection</h2>
  <p class="small">Paste or drop <code>AGENTS.md</code>, <code>CLAUDE.md</code>, <code>.cursorrules</code>, or <code>SKILL.md</code>. Measures upfront per-turn context burn, flags formatting/lint rules better moved into deterministic hooks, and scans for Unicode smuggling, prompt injection, and <code>../</code> escapes.</p>
  <div class="grid-2" style="margin-top:16px">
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
      <div id="am-output"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Cross-Harness Converter</h2>
  <div class="grid-2" style="margin-top:14px">
    <div class="card">
      <label class="field-label" for="am-conv-target">Target Format</label>
      <select id="am-conv-target">
        <option value="skill-md">SKILL.md (with YAML frontmatter)</option>
        <option value="agents-md">Canonical AGENTS.md</option>
        <option value="claude-md-shim">Thin CLAUDE.md shim pointing to AGENTS.md</option>
      </select>
      <label class="field-label" for="am-conv-name">Skill Slug (for SKILL.md)</label>
      <input type="text" id="am-conv-name" value="repo-workflow">
      <div class="toolbar" style="margin-top:14px">
        <button type="button" class="btn primary sm" id="am-conv-copy">Copy Converted Output</button>
      </div>
    </div>
    <div class="card">
      <pre class="code-out" id="am-conv-out"></pre>
    </div>
  </div>
</section>
`;

const ARD_BODY = `
<section class="section" id="tool-ard">
  <h2>1. Validate ARD v0.91 + 1-Click Migrate Legacy <code>ai-catalog.json</code></h2>
  <p class="small">Checks ARD v0.91 conformance rules mirrored in Chrome Lighthouse 13.7 (<code>ard-schema</code>) and upgrades legacy AI Catalog v0.2/v0.9 manifests (<code>id → identifier</code>, <code>host.name → displayName</code>, <code>urn:ai: → urn:air:</code>, deprecated media types, <code>representativeQueries</code>).</p>
  <div class="grid-2" style="margin-top:16px">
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
      <div id="ard-output"></div>
    </div>
  </div>
</section>

<section class="section">
  <h2>2. Migrated ARD v0.91 Output &amp; Live Ecosystem Trackers</h2>
  <div class="grid-2" style="margin-top:14px">
    <div class="card">
      <label class="field-label" for="ard-mig-domain">Publisher Domain (for URN normalization)</label>
      <input type="text" id="ard-mig-domain" value="api.acme.example">
      <div id="ard-mig-changes" style="margin-top:12px"></div>
      <div class="toolbar" style="margin-top:12px">
        <button type="button" class="btn primary sm" id="ard-copy">Copy Migrated ard.json</button>
        <button type="button" class="btn sm" data-copy-target="ard-curl">Copy Live curl Test</button>
      </div>
      <pre class="code-out" id="ard-curl">curl -sSI https://YOUR-DOMAIN/.well-known/ard.json | grep -iE '^(HTTP/|content-type:|link:)'</pre>
      <p class="small" style="margin-top:14px">Looking for live web-wide ARD publisher censuses? See <a href="https://neuronto.com/ard-publishers">Neuronto ARD Registry</a>, <a href="https://peskyhumans.ai/">Pesky Humans</a>, and <a href="https://agenticweb.wiki/protocols/ard/">agenticweb.wiki/protocols/ard/</a>.</p>
    </div>
    <div class="card">
      <pre class="code-out" id="ard-mig-out"></pre>
    </div>
  </div>
</section>
`;

const PAGES = [
  {
    route: "/",
    outFile: "index.html",
    title: "Agentic Resources — Browser-Local Developer Workbench for the Agentic Web",
    description: "Free, 100% browser-local validators, debuggers, linters, and ZIP stack builders for Chrome Lighthouse Agentic Browsing, AI robots.txt, MCP OAuth (RFC 9728), AGENTS.md/SKILL.md, and ARD v0.91.",
    eyebrow: "Agentic Web Problem-Solving Workbench",
    heading: "Fix, lint, and generate agent-ready website files.",
    lede: "Five deterministic, zero-upload developer tools for Chrome Lighthouse Agentic Browsing, AI crawler robots.txt, MCP OAuth 2.1, AGENTS.md/SKILL.md, and ARD v0.91 manifests.",
    bodyHtml: HOME_BODY,
    specLink: "https://agenticweb.wiki/",
    specLabel: "Browse 132+ Specs on agenticweb.wiki",
  },
  {
    route: "/lighthouse-agentic-browsing/",
    outFile: "lighthouse-agentic-browsing/index.html",
    title: "Chrome Lighthouse Agentic Browsing Debugger & ai-catalog.json Fixer — Agentic Resources",
    description: "Drop a Chrome Lighthouse 13.7 / PageSpeed Insights JSON report to diagnose all 7 Agentic Browsing audits and fix 'ai-catalog.json schema is invalid' SPA soft-404 errors.",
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
    title: "AI Bot robots.txt Simulator, Content-Signal & Agentmap Builder — Agentic Resources",
    description: "Simulate exact RFC 9309 longest-match rules for 20 AI bots (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot), detect Cloudflare Managed blocks, and generate Content-Signal + Agentmap robots.txt.",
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
    title: "MCP OAuth 2.1, RFC 9728 & CIMD Pre-Flight Debugger — Agentic Resources",
    description: "Validate MCP server OAuth 2.1 Protected Resource Metadata (RFC 9728), RFC 8414, 401 WWW-Authenticate headers, and SEP-991 CIMD client documents locally in your browser.",
    eyebrow: "MCP OAuth 2.1 · RFC 9728 · SEP-991 CIMD",
    heading: "MCP OAuth & RFC 9728 Discovery Debugger",
    lede: "Catch missing resource indicators, unsafe query-param bearer methods, missing PKCE S256, and DCR/CIMD spoofing traps before MCP clients reject your server.",
    bodyHtml: MCP_OAUTH_BODY,
    specLink: "https://agenticweb.wiki/protocols/oauth-cimd/",
    specLabel: "OAuth CIMD & MCP Auth on agenticweb.wiki",
  },
  {
    route: "/agents-md/",
    outFile: "agents-md/index.html",
    title: "AGENTS.md, CLAUDE.md & SKILL.md Bloat Linter & Converter — Agentic Resources",
    description: "Audit upfront token burn in AGENTS.md, CLAUDE.md, .cursorrules, and SKILL.md files, flag formatting rules better moved to hooks, detect hidden prompt injection, and convert formats.",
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
    title: "ARD v0.91 Validator & ai-catalog.json to ard.json Migrator — Agentic Resources",
    description: "Validate /.well-known/ard.json manifests against ARD v0.91 and Chrome Lighthouse ard-schema rules, and 1-click migrate legacy ai-catalog.json files locally.",
    eyebrow: "ARD v0.91 · IETF DAWN · application/ard+json",
    heading: "ARD v0.91 Validator & ai-catalog.json Migrator",
    lede: "Validate domain-anchored urn:air: identifiers, value-or-reference exclusivity, and representativeQueries locally—or 1-click upgrade legacy ai-catalog.json files.",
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

// Real 404 page (never soft-404 JSON manifests!)
writeOut("404.html", layout({
  route: "/404.html",
  title: "404 Not Found — Agentic Resources",
  description: "Page not found on agenticresources.dev.",
  eyebrow: "HTTP 404",
  heading: "Not Found",
  lede: "This route does not exist on agenticresources.dev. Missing /.well-known/* files intentionally return HTTP 404 so Chrome Lighthouse does not misread HTML as JSON.",
  bodyHtml: `<section class="section"><a class="btn primary" href="/">Back to Workbench →</a></section>`,
}));

// Copy static CSS, UI controller, and pure ESM engine modules into dist/assets/
writeOut("assets/style.css", fs.readFileSync(path.join(ROOT, "static/style.css"), "utf8"));
writeOut("assets/ui.js", fs.readFileSync(path.join(ROOT, "static/ui.js"), "utf8"));
for (const f of fs.readdirSync(path.join(ROOT, "src/engine"))) {
  if (f.endsWith(".js")) {
    writeOut(`assets/engine/${f}`, fs.readFileSync(path.join(ROOT, "src/engine", f), "utf8"));
  }
}

// Machine-readable self-manifests (passes Chrome Lighthouse 13.7 + IETF DAWN cleanly!)
const TODAY = new Date().toISOString().slice(0, 10);
const ARD_MANIFEST = JSON.stringify({
  specVersion: "0.91",
  host: {
    displayName: "Agentic Resources — Agentic Web Developer Workbench",
    identifier: "did:web:agenticresources.dev",
    documentationUrl: `${BASE}/`,
  },
  entries: [
    {
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: "urn:air:agenticresources.dev:tools:workbench",
      displayName: "Agentic Resources Browser-Local Workbench",
      type: "text/html",
      url: `${BASE}/`,
      description: "Browser-local validators, debuggers, linters, and ZIP builders for Chrome Lighthouse Agentic Browsing, AI robots.txt, MCP OAuth RFC 9728, AGENTS.md/SKILL.md, and ARD v0.91.",
      representativeQueries: [
        "Fix Chrome Lighthouse Agentic Browsing ai-catalog.json schema is invalid",
        "Simulate AI bot rules in robots.txt and Content-Signal",
        "Validate MCP OAuth RFC 9728 and ARD v0.91 manifests",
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
      identifier: "urn:air:agenticresources.dev:docs:llms-txt",
      displayName: "Agentic Resources llms.txt Index",
      type: "text/markdown",
      url: `${BASE}/llms.txt`,
      description: "Concise Markdown index of browser-local tools on agenticresources.dev and the companion agenticweb.wiki MCP endpoint.",
      representativeQueries: [
        "List all developer tools on agenticresources.dev",
        "Find agenticresources.dev documentation for LLMs",
      ],
      updatedAt: `${TODAY}T00:00:00Z`,
    },
  ],
}, null, 2) + "\n";

writeOut(".well-known/ard.json", ARD_MANIFEST);
writeOut(".well-known/ai-catalog.json", ARD_MANIFEST);

writeOut("llms.txt", `# Agentic Resources (agenticresources.dev)

> Browser-local problem-solving workbench for the Agentic Web — zero server uploads, zero SSRF, companion to the agenticweb.wiki encyclopedia and MCP server.

## Interactive Tools
- [All-in-One .well-known Stack ZIP Builder](${BASE}/): Generate synchronized ard.json, ai-catalog.json, mcp/server-card.json, agent-card.json, llms.txt, robots.txt, and host headers.
- [Lighthouse Agentic Browsing Fixer](${BASE}/lighthouse-agentic-browsing/): Parse Chrome Lighthouse 13.7 JSON reports locally and generate SPA soft-404 fix configs for Cloudflare, Vercel, Next.js, Netlify, Nginx, and WordPress.
- [AI Bot robots.txt Simulator](${BASE}/robots-ai/): RFC 9309 longest-match simulation across 20 AI bots plus Content-Signal and Agentmap generator.
- [MCP OAuth / RFC 9728 Debugger](${BASE}/mcp-oauth/): Pre-flight validator for OAuth 2.1 Protected Resource Metadata, RFC 8414, WWW-Authenticate headers, and SEP-991 CIMD documents.
- [AGENTS.md & SKILL.md Bloat Linter](${BASE}/agents-md/): Measure upfront context token burn, flag offloadable linter rules, detect hidden Unicode/prompt injection, and convert formats.
- [ARD v0.91 Validator & Migrator](${BASE}/ard/): Validate ARD v0.91 conformance and 1-click migrate legacy ai-catalog.json manifests.

## Spec Authority & Programmatic MCP
- [AgenticWeb.wiki Encyclopedia](https://agenticweb.wiki/): Primary-source specifications, comparisons, and ecosystem analytics across 132+ protocols.
- [AgenticWeb.wiki MCP Server](https://agenticweb.wiki/connect/): Programmatic read-only MCP endpoint at https://agenticweb.wiki/mcp.
`);

writeOut("robots.txt", `User-agent: *
Content-Signal: ai-train=yes, search=yes, ai-input=yes
Allow: /

Agentmap: ${BASE}/.well-known/ard.json
Sitemap: ${BASE}/sitemap.xml
`);

const sitemapUrls = PAGES.map((p) => `  <url><loc>${BASE}${p.route}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n");
writeOut("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls}
</urlset>
`);

console.log(`Built ${PAGES.length} tool pages + 404 + manifests into ${DIST}`);
