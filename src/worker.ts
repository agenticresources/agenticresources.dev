/**
 * agenticresources.dev — Zero-Backend Static Assets Cloudflare Worker.
 * Security invariants:
 *  - ZERO outbound fetch() (no SSRF surface)
 *  - ZERO KV/DB writes (stateless, spam-proof)
 *  - Exact IETF DAWN Content-Types (application/ard+json) & Link: rel="ard"
 *  - Strict CSP allowing only self + Cloudflare Web Analytics beacon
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

const KNOWN_PATHS = new Set([
  "/",
  "/lighthouse-agentic-browsing/",
  "/robots-ai/",
  "/mcp-oauth/",
  "/agents-md/",
  "/ard/",
  "/.well-known/ard.json",
  "/.well-known/ai-catalog.json",
  "/llms.txt",
  "/robots.txt",
  "/sitemap.xml",
]);

const CALLER_RULES: Array<[RegExp, string, string]> = [
  [/OAI-SearchBot|ChatGPT-User|GPTBot/i, "ai_crawler", "openai"],
  [/ClaudeBot|Claude-SearchBot|Claude-User/i, "ai_crawler", "anthropic"],
  [/PerplexityBot|Perplexity-User/i, "ai_crawler", "perplexity"],
  [/Googlebot|Google-InspectionTool|Chrome-Lighthouse/i, "search_bot", "google"],
  [/Bingbot/i, "search_bot", "bing"],
  [/crawler\.exa\.ai|ExaBot/i, "ai_crawler", "exa"],
  [/shapbot\.parallel\.ai|ParallelBot/i, "ai_crawler", "parallel"],
  [/neuronto|ardvark|peskyhumans/i, "ard_crawler", "ard-registry"],
  [/curl\/|python-requests|httpx|Go-http-client|node/i, "cli_client", "cli"],
  [/Mozilla\/5\.0/i, "browser", "browser"],
];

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
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

  if (pathname === "/.well-known/ard.json") {
    headers.set("Content-Type", "application/ard+json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/.well-known/ai-catalog.json") {
    headers.set("Content-Type", "application/ai-catalog+json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/llms.txt") {
    headers.set("Content-Type", "text/markdown; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/robots.txt") {
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=3600");
  } else if (pathname === "/sitemap.xml") {
    headers.set("Content-Type", "application/xml; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=3600");
  } else {
    const ct = headers.get("Content-Type") || "";
    if (ct.includes("text/html")) {
      headers.set("Link", '</.well-known/ard.json>; rel="ard"');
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

    if (request.method !== "GET" && request.method !== "HEAD") {
      return applyHeaders(new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } }), "/");
    }

    const pathname = url.pathname;
    let res = await env.ASSETS.fetch(request);

    // Never return HTML soft-404 for unknown /.well-known/* paths (prevents Lighthouse JSON parse errors)
    if (res.status === 404 && pathname.startsWith("/.well-known/")) {
      res = new Response("Not Found\n", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
      });
    }

    const out = applyHeaders(res, pathname);

    // Enum-only Analytics Engine telemetry (skip static CSS/JS noise)
    if (env.TELEMETRY && !pathname.startsWith("/assets/")) {
      try {
        const caller = classifyCaller(request.headers.get("user-agent"));
        const safePath = KNOWN_PATHS.has(pathname) ? pathname : "/other";
        const surface = pathname.startsWith("/.well-known/")
          ? "well_known"
          : (pathname === "/llms.txt" || pathname === "/robots.txt" ? "machine_text" : "html_page");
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
