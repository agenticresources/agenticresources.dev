/**
 * Chrome Lighthouse 13.7 "Agentic Browsing" JSON Debugger & SPA Soft-404 Fix Generator.
 * Parses real Lighthouse LHR audit structures including details.items tables
 * (ard-schema: {element, issue, severity}; llms-txt: {message}).
 */

import { MAX_LIGHTHOUSE_BYTES, safeJsonParse } from "./security.js";

export const AGENTIC_BROWSING_AUDITS = [
  {
    id: "agent-accessibility-tree",
    group: "Agent Accessibility",
    scored: true,
    title: "Agent Accessibility Tree",
    fix: "Add accessible names (aria-label, <label for>, button text) and valid roles to interactive controls so DOM/accessibility agents can target them.",
    wiki: "https://agenticweb.wiki/protocols/webmcp/",
  },
  {
    id: "cumulative-layout-shift",
    group: "Stability",
    scored: true,
    title: "Cumulative Layout Shift (CLS)",
    fix: "Reserve explicit width/height on images, ads, and async banners (target CLS <= 0.1) so agents do not misclick shifting buttons.",
    wiki: "https://agenticweb.wiki/",
  },
  {
    id: "webmcp-form-coverage",
    group: "WebMCP",
    scored: true,
    title: "WebMCP Form Coverage",
    fix: "Annotate public HTML <form> elements with toolname and tooldescription attributes (and explicit labels on inputs) for Chrome 150+ WebMCP discovery.",
    wiki: "https://agenticweb.wiki/protocols/webmcp/",
  },
  {
    id: "webmcp-schema-validity",
    group: "WebMCP",
    scored: true,
    title: "WebMCP Schema Validity",
    fix: "Ensure every registered tool name matches ^[a-zA-Z0-9_-]+$, every parameter has a valid JSON Schema type/description, and remove hidden honeypot inputs from tool forms.",
    wiki: "https://agenticweb.wiki/protocols/webmcp/",
  },
  {
    id: "webmcp-registered-tools",
    group: "WebMCP",
    scored: false,
    title: "WebMCP Registered Tools (Informational)",
    fix: "Informational only — lists declarative and imperative navigator.modelContext tools found at load time. Does not affect the pass ratio.",
    wiki: "https://agenticweb.wiki/protocols/webmcp/",
  },
  {
    id: "llms-txt",
    group: "Agent Discoverability",
    scored: true,
    title: "llms.txt Discoverability",
    fix: "Serve /llms.txt as text/markdown (>= 50 chars, H1 heading + at least one Markdown link) OR return a clean HTTP 404 (never a 200 OK HTML SPA fallback or HTTP 429).",
    wiki: "https://agenticweb.wiki/protocols/llms-txt/",
  },
  {
    id: "ard-schema",
    group: "Agent Discoverability",
    scored: true,
    title: "ARD Manifest Conformance (ard.json / ai-catalog.json)",
    fix: "Serve valid ARD v0.91 JSON at /.well-known/ard.json with Content-Type: application/ard+json (or return a real 404). Never let SPA catch-alls return 200 OK HTML for /.well-known/*.",
    wiki: "https://agenticweb.wiki/protocols/ard/",
  },
];

export const SOFT_404_RECIPES = {
  "cloudflare-pages": {
    label: "Cloudflare Pages / Workers Assets",
    filename: "_headers + wrangler.jsonc",
    summary: "Stop SPA catch-alls from serving index.html on /.well-known/* and set exact ARD Content-Type.",
    snippet: `# 1. Add /public/_headers:
/.well-known/ard.json
  Content-Type: application/ard+json; charset=utf-8
  Access-Control-Allow-Origin: *

/.well-known/ai-catalog.json
  Content-Type: application/ai-catalog+json; charset=utf-8
  Access-Control-Allow-Origin: *

/llms.txt
  Content-Type: text/markdown; charset=utf-8

# 2. In a Workers Assets entry (wrangler.jsonc: "not_found_handling": "404-page"):
#    Intercept missing /.well-known/* and /llms.txt BEFORE any SPA fallback:
#    const res = await env.ASSETS.fetch(request);
#    if (res.status === 404 && (url.pathname.startsWith('/.well-known/') || url.pathname === '/llms.txt')) {
#      return new Response('Not Found\\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
#    }`,
  },
  vercel: {
    label: "Vercel (SPA / Vite / React)",
    filename: "vercel.json",
    summary: "Use Vercel filesystem routing first, return real 404 for absent /.well-known/* and /llms.txt, then fall back to /index.html without breaking static assets.",
    snippet: JSON.stringify({
      routes: [
        {
          src: "^/\\.well-known/ard\\.json$",
          headers: {
            "Content-Type": "application/ard+json; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
          },
          continue: true,
        },
        {
          src: "^/llms\\.txt$",
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
          },
          continue: true,
        },
        { handle: "filesystem" },
        { src: "^/(?:\\.well-known/.*|llms\\.txt|robots\\.txt|sitemap\\.xml)$", status: 404 },
        { src: "^/.*$", dest: "/index.html" },
      ],
    }, null, 2),
  },
  nextjs: {
    label: "Next.js (App Router)",
    filename: "next.config.mjs",
    summary: "Serve /.well-known/ard.json with application/ard+json and exclude /.well-known/ and /llms.txt from middleware rewrites.",
    snippet: `// next.config.mjs
export default {
  async headers() {
    return [
      {
        source: "/.well-known/ard.json",
        headers: [
          { key: "Content-Type", value: "application/ard+json; charset=utf-8" },
          { key: "Access-Control-Allow-Origin", value: "*" }
        ]
      },
      {
        source: "/llms.txt",
        headers: [
          { key: "Content-Type", value: "text/markdown; charset=utf-8" }
        ]
      }
    ];
  }
};

// In middleware.ts matcher, exclude .well-known and llms.txt:
// export const config = {
//   matcher: ['/((?!_next/static|_next/image|favicon.ico|\\.well-known/|llms\\.txt|robots\\.txt).*)'],
// };`,
  },
  netlify: {
    label: "Netlify",
    filename: "netlify.toml",
    summary: "Return real 404 for missing /.well-known/* and /llms.txt before the SPA fallback rule.",
    snippet: `[[headers]]
  for = "/.well-known/ard.json"
  [headers.values]
    Content-Type = "application/ard+json; charset=utf-8"
    Access-Control-Allow-Origin = "*"

[[headers]]
  for = "/llms.txt"
  [headers.values]
    Content-Type = "text/markdown; charset=utf-8"

# Serve static files when present; return real 404 for absent well-known paths (force = false):
[[redirects]]
  from = "/.well-known/*"
  to = "/404.html"
  status = 404

[[redirects]]
  from = "/llms.txt"
  to = "/404.html"
  status = 404

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200`,
  },
  nginx: {
    label: "Nginx",
    filename: "nginx.conf",
    summary: "Clear mime.types with `types { }` (no semicolon) before `default_type` inside top-level exact locations so .json/.txt serve exact ARD/Markdown MIME types and missing files return 404.",
    snippet: `# Top-level exact locations inside server { ... } (passes nginx -t):
# NOTE: \`types { }\` (no semicolon after '}') clears default .json/.txt mime.types so \`default_type\` applies!
location = /.well-known/ard.json {
    types { }
    default_type application/ard+json;
    add_header Access-Control-Allow-Origin "*" always;
    try_files $uri =404;
}

location = /.well-known/ai-catalog.json {
    types { }
    default_type application/ai-catalog+json;
    add_header Access-Control-Allow-Origin "*" always;
    try_files $uri =404;
}

location ^~ /.well-known/ {
    try_files $uri =404;
}

location = /llms.txt {
    types { }
    default_type text/markdown;
    try_files $uri =404;
}

# Your SPA catch-all stays separate:
location / {
    try_files $uri $uri/ /index.html;
}`,
  },
  wordpress: {
    label: "WordPress / Apache (.htaccess)",
    filename: ".htaccess",
    summary: "Serve static .well-known JSON with proper MIME type and stop WP rewrite rules from returning 200 HTML for missing manifests.",
    snippet: `<IfModule mod_rewrite.c>
RewriteEngine On
# If /.well-known/ard.json, ai-catalog.json, or /llms.txt does not exist on disk, return real 404:
RewriteCond %{REQUEST_URI} ^(?:/\\.well-known/(?:ard|ai-catalog)\\.json|/llms\\.txt)$ [NC]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteRule ^ - [R=404,L]
</IfModule>

<Files "ard.json">
  ForceType application/ard+json
  Header set Access-Control-Allow-Origin "*"
</Files>`,
  },
};

function extractAuditDetailItems(auditObj) {
  const items = auditObj && auditObj.details && Array.isArray(auditObj.details.items) ? auditObj.details.items : [];
  const extracted = [];
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    // ard-schema uses {element, issue, severity}; llms-txt uses {message}; general audits may use text/description/error
    const msg = [it.issue, it.message, it.description, it.error, it.reason]
      .filter((v) => typeof v === "string" && v.trim())
      .join(" — ");
    const elem = typeof it.element === "string" ? it.element : (typeof it.url === "string" ? it.url : "");
    const sev = typeof it.severity === "string" ? it.severity : "";
    if (msg) {
      extracted.push({ element: elem.slice(0, 140), issue: msg.slice(0, 260), severity: sev.slice(0, 40) });
    }
  }
  return extracted;
}

export function analyzeLighthouseReport(rawText) {
  const parsed = safeJsonParse(rawText, { maxBytes: MAX_LIGHTHOUSE_BYTES, maxDepth: 40, maxNodes: 250000 });
  if (!parsed.ok) {
    return {
      ok: false,
      code: parsed.code,
      message: parsed.message,
      isSoft404Hint: parsed.code === "SOFT_404_HTML",
    };
  }

  const root = parsed.value;
  const lhr = root && typeof root === "object" && root.lighthouseResult ? root.lighthouseResult : root;
  const audits = lhr && typeof lhr === "object" && lhr.audits && typeof lhr.audits === "object" ? lhr.audits : null;
  if (!audits) {
    return {
      ok: false,
      code: "NOT_LIGHTHOUSE_JSON",
      message: "Valid JSON, but missing top-level `audits` (or `lighthouseResult.audits`). Export JSON from Chrome DevTools Lighthouse or PageSpeed Insights.",
    };
  }

  const lhVersion = typeof lhr.lighthouseVersion === "string" ? lhr.lighthouseVersion : "unknown";
  const finalUrl = typeof lhr.finalDisplayedUrl === "string"
    ? lhr.finalDisplayedUrl
    : (typeof lhr.finalUrl === "string" ? lhr.finalUrl : "");

  let passed = 0;
  let applicable = 0;
  const results = [];
  const traps = [];

  for (const spec of AGENTIC_BROWSING_AUDITS) {
    const a = audits[spec.id];
    if (!a) {
      results.push({
        ...spec,
        status: "missing_in_report",
        score: null,
        displayValue: "",
        detailItems: [],
        diagnosis: "Audit not present in this Lighthouse report (requires Lighthouse 13.5+ for ard-schema, 13.6+ for ARD v0.91).",
      });
      continue;
    }

    const mode = a.scoreDisplayMode || "";
    const score = typeof a.score === "number" ? a.score : null;
    const detailItems = extractAuditDetailItems(a);
    const detailText = detailItems.map((d) => `${d.element} ${d.issue}`).join(" | ");
    const errText = [a.explanation, a.errorMessage, a.displayValue, a.title, detailText].filter(Boolean).join(" | ");

    let status = "not_applicable";
    if (mode === "error") {
      status = "error";
      if (spec.scored) applicable += 1;
    } else if (!spec.scored || mode === "informative") {
      status = "informative";
    } else if (mode === "notApplicable" || mode === "manual") {
      status = "not_applicable";
    } else if (score !== null && score >= 0.9) {
      status = score < 1 ? "pass_warn" : "pass";
      applicable += 1;
      passed += 1;
    } else {
      status = "fail";
      applicable += 1;
    }

    let diagnosis = spec.fix;
    if (status === "error") {
      diagnosis = `Lighthouse runtime error while running ${spec.id}${a.errorMessage ? `: ${String(a.errorMessage).slice(0, 180)}` : ""} (counted as not passed in pass ratio; re-run Lighthouse).`;
    } else if (status === "fail" && (spec.id === "ard-schema" || spec.id === "llms-txt")) {
      if (/unexpected token\s*['"`]?<|malformed json.*<|received an html page|not valid json|syntaxerror/i.test(errText)) {
        diagnosis = "SPA / Soft-404 Trap detected in Lighthouse details: your server returned HTTP 200 HTML (index.html) instead of JSON/Markdown or HTTP 404. Apply the host recipe below.";
        traps.push({ code: "SPA_SOFT_404_TRAP", audit: spec.id, message: `${spec.id} failed because the origin returned HTML with HTTP 200.` });
      } else if (/advertised ard manifest location could not be loaded|http status 404/i.test(errText)) {
        diagnosis = "Broken advertised ARD link: your robots.txt Agentmap:, HTML <link rel=\"ard\">, or HTTP Link header points to a missing URL.";
        traps.push({ code: "BROKEN_ADVERTISED_ARD_LINK", audit: spec.id, message: "An advertised ARD location returned an error status." });
      } else if (/ai-catalog\.json/i.test(errText)) {
        diagnosis = "Legacy ai-catalog.json schema mismatch or Lighthouse 13.5 naming lag. Migrate to ARD v0.91 (/.well-known/ard.json) using our /ard/ migrator.";
        traps.push({ code: "LEGACY_AI_CATALOG", audit: spec.id, message: "Legacy ai-catalog.json failure detected — migrate to ARD v0.91." });
      } else if (/(?:http\s+(?:status\s+)?|status\s*[:=]?\s*)429\b|\b429\s+too\s+many\s+requests/i.test(errText)) {
        diagnosis = "Origin returned HTTP 429 rate-limit to Lighthouse probe. Exempt /.well-known/ard.json and /llms.txt from aggressive WAF/rate-limit rules.";
        traps.push({ code: "WAF_429_BLOCK", audit: spec.id, message: `${spec.id} hit HTTP 429.` });
      } else if (detailItems.length > 0) {
        diagnosis = detailItems.map((d) => (d.element ? `[${d.element}] ${d.issue}` : d.issue)).join(" • ");
      }
    } else if (status === "pass_warn" && spec.id === "ard-schema") {
      if (/legacy location/i.test(errText)) {
        traps.push({ code: "LEGACY_DISCOVERY_WARNING", audit: spec.id, message: "Manifest was only found via legacy ai-catalog path (score 0.9)." });
      }
      if (/manifest location could not be loaded/i.test(errText)) {
        traps.push({ code: "BROKEN_ADVERTISED_ARD_LINK", audit: spec.id, message: "An advertised ARD manifest location could not be loaded (score 0.9)." });
      }
      diagnosis = detailItems.length > 0
        ? `Scored 0.9 (counts as Pass with warnings): ${detailItems.map((d) => (d.element ? `[${d.element}] ${d.issue}` : d.issue)).join(" • ")}`
        : "Scored 0.9 (counts as Pass with warnings): check media types, legacy ai-catalog path, or representativeQueries (2-5).";
    } else if (status === "pass") {
      diagnosis = "Passing.";
    } else if (status === "not_applicable") {
      diagnosis = "Not applicable (no penalty in Lighthouse Agentic Browsing pass ratio).";
    }

    results.push({
      ...spec,
      status,
      score,
      displayValue: typeof a.displayValue === "string" ? a.displayValue.slice(0, 140) : "",
      explanation: typeof a.explanation === "string" ? a.explanation.slice(0, 220) : "",
      detailItems,
      diagnosis,
    });
  }

  const robotsAudit = audits["robots-txt"];
  if (robotsAudit && robotsAudit.score === 0) {
    const rawItems = JSON.stringify(robotsAudit.details || "");
    if (/agentmap/i.test(rawItems)) {
      traps.push({
        code: "LIGHTHOUSE_PRE_13_7_AGENTMAP_BUG",
        audit: "robots-txt",
        message: "Older Lighthouse (< 13.7.0) flagged `Agentmap:` in robots.txt as an SEO error (fixed in Lighthouse 13.7.0, Dec 2 2026).",
      });
    }
  }

  return {
    ok: true,
    lighthouseVersion: lhVersion,
    finalUrl,
    ratio: `${passed}/${applicable}`,
    passed,
    applicable,
    traps,
    audits: results,
  };
}

// Matches real Chrome Lighthouse 13.7 LHR table structure (details.items)
export const SAMPLE_BROKEN_LIGHTHOUSE = JSON.stringify({
  lighthouseVersion: "13.7.0",
  finalDisplayedUrl: "https://example-spa.dev/",
  audits: {
    "agent-accessibility-tree": { score: 1, scoreDisplayMode: "numeric", title: "Agent accessibility tree" },
    "cumulative-layout-shift": { score: 0.98, scoreDisplayMode: "numeric", displayValue: "0.02" },
    "webmcp-form-coverage": { score: null, scoreDisplayMode: "notApplicable" },
    "webmcp-schema-validity": { score: null, scoreDisplayMode: "notApplicable" },
    "webmcp-registered-tools": { score: null, scoreDisplayMode: "informative", displayValue: "0 tools" },
    "llms-txt": {
      score: 0,
      scoreDisplayMode: "binary",
      title: "llms.txt is invalid",
      details: {
        type: "table",
        items: [
          { message: "Received an HTML page instead of the llms.txt file. The server may have returned a fallback page because the file is missing." },
        ],
      },
    },
    "ard-schema": {
      score: 0,
      scoreDisplayMode: "numeric",
      title: "ARD manifest is invalid",
      details: {
        type: "table",
        items: [
          {
            element: "Root",
            issue: "Malformed JSON in manifest: SyntaxError: Unexpected token '<', \"<!doctype \"... is not valid JSON",
            severity: "Error",
          },
        ],
      },
    },
    "robots-txt": {
      score: 0,
      scoreDisplayMode: "binary",
      details: { items: [{ message: "Unknown directive Agentmap" }] },
    },
  },
}, null, 2);
