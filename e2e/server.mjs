/**
 * Local loopback-only E2E test server mirroring src/worker.ts headers, CSP, 301s, and 404s.
 * Binds strictly to 127.0.0.1 (never 0.0.0.0).
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.E2E_PORT || 4173);

const STRICT_CSP =
  "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src https://cloudflareinsights.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";

const PAGE_DIRS = new Set([
  "/lighthouse-agentic-browsing",
  "/robots-ai",
  "/mcp-oauth",
  "/agents-md",
  "/ard",
]);

const MIME_MAP = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function baseHeaders(pathname, contentType) {
  const h = {
    "Content-Security-Policy": STRICT_CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Type": contentType,
  };
  if (pathname === "/.well-known/ard.json") {
    h["Content-Type"] = "application/ard+json; charset=utf-8";
    h["Access-Control-Allow-Origin"] = "*";
  } else if (pathname === "/.well-known/ai-catalog.json") {
    h["Content-Type"] = "application/ai-catalog+json; charset=utf-8";
    h["Access-Control-Allow-Origin"] = "*";
  } else if (pathname === "/tools.json") {
    h["Content-Type"] = "application/json; charset=utf-8";
    h["Access-Control-Allow-Origin"] = "*";
  } else if (pathname === "/llms.txt") {
    h["Content-Type"] = "text/markdown; charset=utf-8";
    h["Access-Control-Allow-Origin"] = "*";
  } else if (contentType.includes("text/html")) {
    h["Link"] = '</.well-known/ard.json>; rel="ard"';
  }
  return h;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;

  if (pathname === "/index.html") {
    res.writeHead(301, { Location: `/${url.search}` });
    res.end();
    return;
  }
  if (pathname.endsWith("/index.html")) {
    const dir = pathname.slice(0, -"/index.html".length);
    if (PAGE_DIRS.has(dir)) {
      res.writeHead(301, { Location: `${dir}/${url.search}` });
      res.end();
      return;
    }
  }
  if (PAGE_DIRS.has(pathname)) {
    res.writeHead(301, { Location: `${pathname}/${url.search}` });
    res.end();
    return;
  }

  if (pathname === "/404" || pathname === "/404.html") {
    const body = fs.readFileSync(path.join(DIST, "404.html"));
    res.writeHead(404, baseHeaders(pathname, "text/html; charset=utf-8"));
    res.end(body);
    return;
  }

  const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
  let filePath = path.join(DIST, safeRel);
  if (pathname.endsWith("/")) filePath = path.join(filePath, "index.html");

  if (!filePath.startsWith(DIST) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    if (pathname.startsWith("/.well-known/")) {
      res.writeHead(404, baseHeaders(pathname, "text/plain; charset=utf-8"));
      res.end("Not Found\n");
      return;
    }
    const body = fs.readFileSync(path.join(DIST, "404.html"));
    res.writeHead(404, baseHeaders(pathname, "text/html; charset=utf-8"));
    res.end(body);
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const ct = MIME_MAP[ext] || "application/octet-stream";
  const body = fs.readFileSync(filePath);
  res.writeHead(200, baseHeaders(pathname, ct));
  res.end(req.method === "HEAD" ? undefined : body);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`E2E server listening on http://127.0.0.1:${PORT}`);
});
