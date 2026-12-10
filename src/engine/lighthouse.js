/**
 * Chrome Lighthouse 13.7 "Agentic Browsing" JSON Debugger & SPA Soft-404 Fix Generator.
 * Covers all 7 audits: agent-accessibility-tree, cumulative-layout-shift,
 * webmcp-form-coverage, webmcp-schema-validity, webmcp-registered-tools, llms-txt, ard-schema.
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
    filename: "_headers + worker/redirect config",
    summary: "Stop SPA catch-alls from serving index.html on /.well-known/* and set exact ARD Content-Type.",
    snippet: `# 1. Put real files in /public/.well-known/ard.json (and /public/llms.txt)
#    OR disable SPA catch-all for /.well-known/* in your Worker/Functions.
#
# 2. Add /public/_headers:
/.well-known/ard.json
  Content-Type: application/ard+json; charset=utf-8
  Access-Control-Allow-Origin: *

/.well-known/ai-catalog.json
  Content-Type: application/ai-catalog+json; charset=utf-8
  Access-Control-Allow-Origin: *

/llms.txt
  Content-Type: text/markdown; charset=utf-8

# 3. In wrangler.jsonc (Workers Assets), use real 404-page (NOT single-page-application)
#    or handle /.well-known/* explicitly before falling back to index.html:
#    if (url.pathname.startsWith('/.well-known/') || url.pathname === '/llms.txt') {
#      const asset = await env.ASSETS.fetch(request);
#      return asset.status === 404 ? new Response('Not Found', { status: 404 }) : asset;
#    }`,
  },
  vercel: {
    label: "Vercel (SPA / Vite / React)",
    filename: "vercel.json",
    summary: "Exclude /.well-known/* and /llms.txt from the SPA rewrite to /index.html so missing manifests return real 404.",
    snippet: `{
  "rewrites": [
    {
      "source": "/((?!\\.well-known/|llms\\.txt|robots\\.txt|sitemap\\.xml).*)",
      "destination": "/index.html"
    }
  ],
  "headers": [
    {
      "source": "/.well-known/ard.json",
      "headers": [
        { "key": "Content-Type", "value": "application/ard+json; charset=utf-8" },
        { "key": "Access-Control-Allow-Origin", "value": "*" }
      ]
    },
    {
      "source": "/llms.txt",
      "headers": [
        { "key": "Content-Type", "value": "text/markdown; charset=utf-8" }
      ]
    }
  ]
}`,
  },
  nextjs: {
    label: "Next.js (App Router)",
    filename: "next.config.mjs",
    summary: "Serve /.well-known/ard.json with application/ard+json and prevent middleware rewrites from swallowing 404s.",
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
    summary: "Place static files in public/.well-known/ and ensure _redirects does not use force=true over missing well-known files.",
    snippet: `[[headers]]
  for = "/.well-known/ard.json"
  [headers.values]
    Content-Type = "application/ard+json; charset=utf-8"
    Access-Control-Allow-Origin = "*"

[[headers]]
  for = "/llms.txt"
  [headers.values]
    Content-Type = "text/markdown; charset=utf-8"

# Return real 404 for absent well-known paths BEFORE SPA catch-all:
[[redirects]]
  from = "/.well-known/*"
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
    summary: "Stop try_files from falling back to /index.html on /.well-known/* and /llms.txt.",
    snippet: `location ^~ /.well-known/ {
    try_files $uri =404;
    location = /.well-known/ard.json {
        default_type application/ard+json;
        add_header Access-Control-Allow-Origin "*" always;
        try_files $uri =404;
    }
}

location = /llms.txt {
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
# If /.well-known/ard.json or ai-catalog.json does not exist on disk, return real 404:
RewriteCond %{REQUEST_URI} ^/\\.well-known/(ard|ai-catalog)\\.json$ [NC]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteRule ^ - [R=404,L]
</IfModule>

<Files "ard.json">
  ForceType application/ard+json
  Header set Access-Control-Allow-Origin "*"
</Files>`,
  },
};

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
  // Support both raw Lighthouse LHR and PageSpeed Insights API wrapper ({ lighthouseResult: ... })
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
        diagnosis: "Audit not present in this Lighthouse report (requires Lighthouse 13.5+ for ard-schema, 13.6+ for ARD v0.91).",
      });
      continue;
    }

    const mode = a.scoreDisplayMode || "";
    const score = typeof a.score === "number" ? a.score : null;
    const errText = [a.explanation, a.errorMessage, a.displayValue, a.title].filter(Boolean).join(" | ");

    let status = "not_applicable";
    if (!spec.scored || mode === "informative") {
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
    if (status === "fail" && (spec.id === "ard-schema" || spec.id === "llms-txt")) {
      if (/unexpected token\s*['"`]?<|html|not valid json|syntaxerror/i.test(errText)) {
        diagnosis = "SPA / Soft-404 Trap detected: your server returned 200 OK HTML (index.html) instead of JSON/Markdown or HTTP 404. Apply the host recipe below.";
        traps.push({ code: "SPA_SOFT_404_TRAP", audit: spec.id, message: `${spec.id} failed because the server returned HTML with HTTP 200.` });
      } else if (/ai-catalog\.json/i.test(errText)) {
        diagnosis = "Legacy ai-catalog.json schema mismatch or Lighthouse 13.5 naming lag. Migrate to ARD v0.91 (/.well-known/ard.json) using our /ard/ migrator.";
        traps.push({ code: "LEGACY_AI_CATALOG", audit: spec.id, message: "Legacy ai-catalog.json failure detected — migrate to ARD v0.91." });
      } else if (/429/.test(errText)) {
        diagnosis = "Origin returned HTTP 429 rate-limit to Lighthouse probe. Exempt /.well-known/ard.json and /llms.txt from aggressive WAF/rate-limit rules.";
        traps.push({ code: "WAF_429_BLOCK", audit: spec.id, message: `${spec.id} hit HTTP 429.` });
      }
    } else if (status === "pass_warn" && spec.id === "ard-schema") {
      diagnosis = "Scored 0.9 (counts as Pass, but has best-practice warnings): check legacy ai-catalog.json path, missing representativeQueries (2-5), or deprecated media types.";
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
      diagnosis,
    });
  }

  // Check for the pre-13.7 robots-txt Agentmap SEO conflict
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

export const SAMPLE_BROKEN_LIGHTHOUSE = JSON.stringify({
  lighthouseVersion: "13.6.0",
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
      explanation: "Fetched /llms.txt returned HTTP 200 text/html (<!doctype html>) instead of Markdown.",
    },
    "ard-schema": {
      score: 0,
      scoreDisplayMode: "numeric",
      title: "ai-catalog.json schema is invalid",
      explanation: "SyntaxError: Unexpected token '<', \"<!doctype \"... is not valid JSON at /.well-known/ai-catalog.json",
    },
    "robots-txt": {
      score: 0,
      scoreDisplayMode: "binary",
      details: { items: [{ message: "Unknown directive Agentmap" }] },
    },
  },
}, null, 2);
