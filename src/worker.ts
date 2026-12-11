/**
 * agenticresources.dev — Zero-Backend Static Assets Cloudflare Worker.
 * Security invariants:
 *  - ZERO outbound fetch() (no SSRF surface)
 *  - ZERO KV/DB writes (stateless, spam-proof)
 *  - Exact IETF DAWN Content-Types (application/ard+json) & Link: rel="ard"
 *  - Strict CSP allowing only self + Cloudflare Web Analytics beacon
 *  - Explicit 301 canonical redirects (never 307) & real 404 on /404 and missing /.well-known/*
 *  - Enum-only Analytics Engine telemetry (never logs raw query/payload/UA strings)
 */

export interface AnalyticsEngineDataset {
  writeDataPoint(event?: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsFetcher;
  TELEMETRY?: AnalyticsEngineDataset;
}

export const STRICT_CSP =
  "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src https://cloudflareinsights.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";

export const CONTENT_SIGNAL = "ai-train=yes, search=yes, ai-input=yes";
export const DISCOVERY_LINK =
  '</.well-known/ard.json>; rel="ard"; type="application/ard+json", </.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"';

const PAGE_DIRS = new Set([
  "/lighthouse-agentic-browsing",
  "/robots-ai",
  "/mcp-oauth",
  "/agents-md",
  "/ard",
]);

const NEGOTIABLE_MD_ROUTES: Record<string, string> = {
  "/": "/index.md",
  "/lighthouse-agentic-browsing/": "/lighthouse-agentic-browsing/index.md",
  "/robots-ai/": "/robots-ai/index.md",
  "/mcp-oauth/": "/mcp-oauth/index.md",
  "/agents-md/": "/agents-md/index.md",
  "/ard/": "/ard/index.md",
};

const KNOWN_PATHS = new Set([
  "/",
  "/lighthouse-agentic-browsing/",
  "/robots-ai/",
  "/mcp-oauth/",
  "/agents-md/",
  "/ard/",
  "/index.md",
  "/lighthouse-agentic-browsing/index.md",
  "/robots-ai/index.md",
  "/mcp-oauth/index.md",
  "/agents-md/index.md",
  "/ard/index.md",
  "/.well-known/ard.json",
  "/.well-known/ai-catalog.json",
  "/.well-known/api-catalog",
  "/.well-known/security.txt",
  "/tools.json",
  "/llms.txt",
  "/AGENTS.md",
  "/robots.txt",
  "/sitemap.xml",
]);

function isCorsMachinePath(pathname: string): boolean {
  return (
    pathname.startsWith("/.well-known/") ||
    pathname === "/tools.json" ||
    pathname === "/llms.txt" ||
    pathname === "/AGENTS.md" ||
    pathname.endsWith(".md")
  );
}

const CALLER_RULES: Array<[RegExp, string, string]> = [
  [/OAI-SearchBot|OAI-AdsBot|ChatGPT-User|GPTBot/i, "ai_crawler", "openai"],
  [/ClaudeBot|Claude-SearchBot|Claude-User|Claude-Agent/i, "ai_crawler", "anthropic"],
  [/PerplexityBot|Perplexity-User/i, "ai_crawler", "perplexity"],
  [/Meta-WebIndexer|Meta-ExternalAgent|Meta-ExternalFetcher/i, "ai_crawler", "meta"],
  [/Cloudflare-AI-Search/i, "ai_crawler", "cloudflare"],
  [/Googlebot|Google-InspectionTool|Chrome-Lighthouse/i, "search_bot", "google"],
  [/Bingbot/i, "search_bot", "bing"],
  [/crawler\.exa\.ai|ExaBot/i, "ai_crawler", "exa"],
  [/shapbot\.parallel\.ai|ParallelBot/i, "ai_crawler", "parallel"],
  [/neuronto|ardvark|peskyhumans/i, "ard_crawler", "ard-registry"],
  [/curl\/|python-requests|Python-urllib|httpx|Go-http-client|node/i, "cli_client", "cli"],
  [/Mozilla\/5\.0/i, "browser", "browser"],
];

export function wantsMarkdown(accept: string | null): boolean {
  if (!accept) return false;
  let mdQ = -1;
  let htmlQ = -1;
  for (const part of accept.split(",")) {
    const segs = part.trim().split(";").map((s) => s.trim());
    const media = (segs[0] || "").toLowerCase();
    if (media !== "text/markdown" && media !== "text/html") continue;
    let q = 1;
    for (const param of segs.slice(1)) {
      const m = /^q=([0-9.]+)$/i.exec(param);
      if (m) {
        const parsed = Number(m[1]);
        if (Number.isFinite(parsed)) q = parsed;
      }
    }
    if (media === "text/markdown" && q > mdQ) mdQ = q;
    if (media === "text/html" && q > htmlQ) htmlQ = q;
  }
  return mdQ > 0 && mdQ >= htmlQ;
}

export function classifyCaller(ua: string | null): { kind: string; name: string } {
  const s = ua || "";
  for (const [re, kind, name] of CALLER_RULES) {
    if (re.test(s)) return { kind, name };
  }
  return { kind: "other", name: "other" };
}

export function safeRefererHost(ref: string | null): string {
  if (!ref) return "";
  try {
    const h = new URL(ref).hostname.toLowerCase();
    return /^[a-z0-9.-]{1,120}$/.test(h) ? h : "";
  } catch {
    return "";
  }
}

export function applyHeaders(res: Response, pathname: string): Response {
  const headers = new Headers(res.headers);
  headers.set("Content-Security-Policy", STRICT_CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), tools=(self)");

  if (pathname === "/.well-known/ard.json") {
    headers.set("Content-Type", "application/ard+json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/.well-known/ai-catalog.json") {
    headers.set("Content-Type", "application/ai-catalog+json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/.well-known/api-catalog") {
    headers.set("Content-Type", "application/linkset+json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/.well-known/security.txt") {
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/tools.json") {
    headers.set("Content-Type", "application/json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Content-Signal", CONTENT_SIGNAL);
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/llms.txt" || pathname === "/AGENTS.md") {
    headers.set("Content-Type", "text/markdown; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Content-Signal", CONTENT_SIGNAL);
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname.endsWith(".md") && res.status === 200) {
    headers.set("Content-Type", "text/markdown; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Content-Signal", CONTENT_SIGNAL);
    headers.set("Link", DISCOVERY_LINK);
    headers.set("Cache-Control", "public, max-age=600, stale-while-revalidate=3600");
  } else if (pathname === "/robots.txt") {
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Content-Signal", CONTENT_SIGNAL);
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/sitemap.xml") {
    headers.set("Content-Type", "application/xml; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=3600");
  } else {
    const ct = headers.get("Content-Type") || "";
    if (ct.includes("text/html") || ct.includes("text/markdown")) {
      headers.set("Link", DISCOVERY_LINK);
      headers.set("Content-Signal", CONTENT_SIGNAL);
      if (ct.includes("text/markdown")) {
        headers.set("Access-Control-Allow-Origin", "*");
      }
      if (Object.hasOwn(NEGOTIABLE_MD_ROUTES, pathname)) {
        headers.set("Vary", "Accept");
      }
      headers.set("Cache-Control", "public, max-age=600, stale-while-revalidate=3600");
    } else if (pathname.startsWith("/assets/")) {
      headers.set("Cache-Control", "public, max-age=3600");
    }
  }

  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol === "http:") {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    const pathname = url.pathname;

    if (request.method === "OPTIONS" && isCorsMachinePath(pathname)) {
      return applyHeaders(
        new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "Accept, Content-Type",
            "Access-Control-Max-Age": "86400",
          },
        }),
        pathname,
      );
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return applyHeaders(new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD, OPTIONS" } }), "/");
    }

    // Explicit 301 canonical redirects (replaces Cloudflare Assets default 307 redirects)
    if (pathname === "/index.html") {
      return Response.redirect(`${url.origin}/${url.search}`, 301);
    }
    if (pathname.endsWith("/index.html")) {
      const dir = pathname.slice(0, -"/index.html".length);
      if (PAGE_DIRS.has(dir)) {
        return Response.redirect(`${url.origin}${dir}/${url.search}`, 301);
      }
    }
    if (PAGE_DIRS.has(pathname)) {
      return Response.redirect(`${url.origin}${pathname}/${url.search}`, 301);
    }

    // Never return HTTP 200 or blank 307 when /404 or /404.html is requested directly
    if (pathname === "/404" || pathname === "/404.html") {
      let page404 = await env.ASSETS.fetch(new Request(`${url.origin}/404`, { method: request.method }));
      if (page404.status >= 300 && page404.status < 400) {
        page404 = await env.ASSETS.fetch(new Request(`${url.origin}/404.html`, { method: request.method }));
      }
      const cleanHeaders = new Headers(page404.headers);
      cleanHeaders.delete("Location");
      const forced404 = new Response(page404.body, { status: 404, headers: cleanHeaders });
      return applyHeaders(forced404, pathname);
    }

    // Serve clean Markdown twins when client explicitly negotiates Accept: text/markdown
    let res: Response;
    let servedMarkdown = false;
    const mdAssetPath = Object.hasOwn(NEGOTIABLE_MD_ROUTES, pathname) ? NEGOTIABLE_MD_ROUTES[pathname] : null;
    if (mdAssetPath && wantsMarkdown(request.headers.get("accept"))) {
      const mdRes = await env.ASSETS.fetch(new Request(`${url.origin}${mdAssetPath}`, { method: "GET" }));
      if (mdRes.status === 200) {
        const mdBody = await mdRes.text();
        const estTokens = String(Math.max(1, Math.ceil(new TextEncoder().encode(mdBody).length / 4)));
        res = new Response(request.method === "HEAD" ? null : mdBody, {
          status: 200,
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "X-Markdown-Tokens": estTokens,
          },
        });
        servedMarkdown = true;
      } else {
        res = await env.ASSETS.fetch(request);
      }
    } else {
      res = await env.ASSETS.fetch(request);
    }

    // Upgrade ONLY same-origin ASSETS 307/308 redirects to permanent 301 (blocks protocol-relative open redirects)
    if ((res.status === 307 || res.status === 308) && res.headers.get("Location")) {
      const target = new URL(res.headers.get("Location")!, url.origin);
      if (target.origin === url.origin) {
        return Response.redirect(target.toString(), 301);
      }
      return applyHeaders(new Response("Bad Request", { status: 400 }), pathname);
    }

    // Never return HTML soft-404 for unknown /.well-known/* paths
    if (res.status === 404 && pathname.startsWith("/.well-known/")) {
      res = new Response("Not Found\n", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
      });
    }

    const out = applyHeaders(res, pathname);

    if (env.TELEMETRY && !pathname.startsWith("/assets/")) {
      try {
        const caller = classifyCaller(request.headers.get("user-agent"));
        const safePath = KNOWN_PATHS.has(pathname) ? pathname : "/other";
        const surface = pathname.startsWith("/.well-known/")
          ? "well_known"
          : (servedMarkdown || pathname.endsWith(".md") || pathname === "/llms.txt" || pathname === "/AGENTS.md" || pathname === "/robots.txt" || pathname === "/tools.json" ? "machine_text" : "html_page");
        const country = ((request as unknown as { cf?: { country?: string } }).cf?.country || "XX").slice(0, 4);
        const refHost = safeRefererHost(request.headers.get("referer"));
        env.TELEMETRY.writeDataPoint({
          indexes: [surface],
          blobs: [surface, caller.kind, caller.name, safePath, "agenticresources.dev", "", country, request.method, refHost, ""],
          doubles: [out.status, 1],
        });
      } catch {
        // Telemetry must never break responses
      }
    }

    return out;
  },
};
