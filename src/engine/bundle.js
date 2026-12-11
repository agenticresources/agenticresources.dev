/**
 * All-in-One Agent-Ready Stack Bundle Builder + Zero-Dependency Pure-JS ZIP Writer (Store mode).
 * - Validates domain explicitly (never silently substitutes example.com)
 * - Opt-in MCP Server Card (SEP-2127 Final) & A2A Agent Card (never invents unrequested endpoints)
 * - Optional llms.txt ARD entry (with clear Lighthouse 0.9 text/markdown note)
 * - Writes real UTC DOS timestamps into ZIP local & central headers
 */

import { generateRobotsTxt } from "./robots.js";
import { isValidHttpsUrl, normalizeDomain } from "./security.js";

export const MCP_SERVER_CARD_SCHEMA_V1 = "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json";

function reverseDns(domain) {
  return domain.split(".").reverse().join(".");
}

function slugify(str) {
  return String(str || "server").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "server";
}

export function buildAgentStackFiles({
  domain = "",
  siteName = "Example",
  description = "API and documentation surface for AI agents.",
  siteType = "saas",
  mcpUrl = "",
  includeMcp,
  includeA2a = false,
  includeLlmsInArd,
  allowTraining = false,
  hostPlatform = "cloudflare",
} = {}) {
  const dom = normalizeDomain(domain);
  if (!dom) {
    return {
      ok: false,
      code: "INVALID_DOMAIN",
      message: "Enter a valid domain name (e.g. acme.dev) — refusing to silently fall back to example.com.",
      files: [],
    };
  }

  const name = String(siteName || dom).replace(/[\r\n]+/g, " ").trim().slice(0, 100);
  // Collapse newlines so multi-line descriptions never inject Markdown headings into llms.txt
  const desc = String(description || "Agent-ready site.").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  const desc100 = desc.length > 100 ? desc.slice(0, 97).trimEnd() + "..." : desc;
  const rawMcp = String(mcpUrl || "").trim();
  const hasMcp = includeMcp !== undefined ? Boolean(includeMcp) : (siteType === "saas" || Boolean(rawMcp));
  const hasA2a = Boolean(includeA2a);
  if (hasMcp && rawMcp && !isValidHttpsUrl(rawMcp)) {
    return {
      ok: false,
      code: "INVALID_MCP_URL",
      message: "MCP endpoint URL must be a valid https:// URL (or leave blank to default to https://<domain>/mcp).",
      files: [],
    };
  }
  const validMcp = rawMcp ? rawMcp : `https://${dom}/mcp`;
  // For docs/commerce (no MCP/A2A selected), default includeLlmsInArd=true so ard.json & ai-catalog.json are still generated!
  const withLlmsInArd = includeLlmsInArd !== undefined ? Boolean(includeLlmsInArd) : (!hasMcp && !hasA2a);
  const today = new Date().toISOString().slice(0, 10);
  const cardName = `${reverseDns(dom)}/${slugify(name)}`.slice(0, 200);

  const ardEntries = [];

  if (hasMcp) {
    ardEntries.push({
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: `urn:air:${dom}:mcp-server`,
      displayName: `${name} MCP Server`,
      type: "application/mcp-server-card+json",
      url: `https://${dom}/.well-known/mcp/server-card.json`,
      description: `Streamable HTTP Model Context Protocol server for ${name}.`,
      representativeQueries: [
        `Connect to ${name} over MCP`,
        `What MCP tools does ${name} expose?`,
      ],
      updatedAt: `${today}T00:00:00Z`,
    });
  }

  if (hasA2a) {
    ardEntries.push({
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: `urn:air:${dom}:agent-card`,
      displayName: `${name} A2A Agent Card`,
      type: "application/a2a-agent-card+json",
      url: `https://${dom}/.well-known/agent-card.json`,
      description: desc,
      representativeQueries: [
        `What capabilities does ${name} expose to AI agents?`,
        `Connect to the ${name} agent endpoint`,
      ],
      updatedAt: `${today}T00:00:00Z`,
    });
  }

  if (withLlmsInArd) {
    ardEntries.push({
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: `urn:air:${dom}:llms-txt`,
      displayName: `${name} LLM Documentation Index`,
      type: "text/markdown",
      url: `https://${dom}/llms.txt`,
      description: desc,
      representativeQueries: [
        `Where is the ${name} documentation for AI agents?`,
        `What does ${name} offer?`,
      ],
      updatedAt: `${today}T00:00:00Z`,
    });
  }

  const ardJson = JSON.stringify({
    specVersion: "1.0",
    host: {
      displayName: name,
      identifier: `did:web:${dom}`,
      documentationUrl: `https://${dom}/`,
    },
    entries: ardEntries,
  }, null, 2) + "\n";

  // SEP-2127 Final (2026-10-06) MCP Server Card shape
  const mcpCardJson = JSON.stringify({
    $schema: MCP_SERVER_CARD_SCHEMA_V1,
    name: cardName,
    title: name,
    version: "1.0.0",
    description: desc100,
    websiteUrl: `https://${dom}/`,
    remotes: [
      {
        type: "streamable-http",
        url: validMcp,
        supportedProtocolVersions: ["2026-07-28", "2025-11-25"],
      },
    ],
  }, null, 2) + "\n";

  const agentCardJson = JSON.stringify({
    protocolVersion: "1.0",
    name: `${name} Agent`,
    description: desc,
    version: "1.0.0",
    provider: {
      organization: name,
      url: `https://${dom}/`,
    },
    supportedInterfaces: [
      { url: `https://${dom}/a2a`, protocolBinding: "JSONRPC", protocolVersion: "1.0" },
    ],
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["text/plain", "application/json"],
    defaultOutputModes: ["text/plain", "application/json"],
    skills: [
      {
        id: "primary-lookup",
        name: `${name} Lookup`,
        description: desc,
        tags: [siteType, "agentic-web"],
      },
    ],
  }, null, 2) + "\n";

  const contentSignalValue = `search=yes, ai-input=yes, ai-train=${allowTraining ? "yes" : "no"}`;

  const apiCatalogJson = JSON.stringify({
    linkset: [
      {
        anchor: hasMcp ? validMcp : `https://${dom}/llms.txt`,
        "service-desc": [
          hasMcp
            ? { href: `https://${dom}/.well-known/mcp/server-card.json`, type: "application/mcp-server-card+json" }
            : { href: `https://${dom}/llms.txt`, type: "text/markdown" },
        ],
        "service-doc": [
          { href: `https://${dom}/llms.txt`, type: "text/markdown" },
        ],
        ...(ardEntries.length > 0
          ? { describedby: [{ href: `https://${dom}/.well-known/ard.json`, type: "application/ard+json" }] }
          : {}),
      },
    ],
  }, null, 2) + "\n";

  const agentsMd = [
    `# ${name} — Agent Instructions`,
    "",
    "## Scope",
    `- ${desc}`,
    `- Primary domain: https://${dom}/`,
    "",
    "## Discovery & Machine Endpoints",
    ...(ardEntries.length > 0 ? [`- ARD manifest: https://${dom}/.well-known/ard.json`] : []),
    `- RFC 9727 API catalog: https://${dom}/.well-known/api-catalog`,
    ...(hasMcp ? [`- MCP server card: https://${dom}/.well-known/mcp/server-card.json (${validMcp})`] : []),
    ...(hasA2a ? [`- A2A agent card: https://${dom}/.well-known/agent-card.json`] : []),
    `- Markdown index: https://${dom}/llms.txt`,
    `- Crawler policy: https://${dom}/robots.txt (Content-Signal: ${contentSignalValue})`,
    "",
  ].join("\n");

  const llmsTxt = [
    `# ${name}`,
    "",
    `> ${desc}`,
    "",
    "## Agent Discovery & Endpoints",
    ...(ardEntries.length > 0 ? [`- [ARD Manifest](https://${dom}/.well-known/ard.json): Machine-readable Agentic Resource Discovery catalog`] : []),
    `- [RFC 9727 API Catalog](https://${dom}/.well-known/api-catalog): Linkset catalog for machine endpoints`,
    ...(hasMcp ? [`- [MCP Server Card](https://${dom}/.well-known/mcp/server-card.json): SEP-2127 Model Context Protocol card (${validMcp})`] : []),
    ...(hasA2a ? [`- [A2A Agent Card](https://${dom}/.well-known/agent-card.json): Agent2Agent v1.0 descriptor`] : []),
    `- [Agent Instructions (AGENTS.md)](https://${dom}/AGENTS.md): Concise machine orientation for coding agents`,
    `- [Robots & AI Crawler Policy](https://${dom}/robots.txt): Crawler permissions and Content-Signal`,
    "",
  ].join("\n");

  const robotsTxt = generateRobotsTxt({
    domain: dom,
    allowSearch: true,
    allowLiveFetch: true,
    allowTraining,
    includeContentSignal: true,
    includeAgentmap: ardEntries.length > 0,
    includeSitemap: true,
  });

  const linkHeaderVal = [
    ...(ardEntries.length > 0 ? ['</.well-known/ard.json>; rel="ard"; type="application/ard+json"'] : []),
    '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
  ].join(", ");

  const headersFile = hostPlatform === "vercel"
    ? {
        path: "vercel.json",
        content: JSON.stringify({
          routes: [
            ...(ardEntries.length > 0
              ? [{
                  src: "^/\\.well-known/ard\\.json$",
                  headers: { "Content-Type": "application/ard+json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
                  continue: true,
                }]
              : []),
            {
              src: "^/\\.well-known/api-catalog$",
              headers: { "Content-Type": "application/linkset+json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
              continue: true,
            },
            ...(hasMcp
              ? [{
                  src: "^/\\.well-known/mcp/server-card\\.json$",
                  headers: { "Content-Type": "application/mcp-server-card+json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
                  continue: true,
                }]
              : []),
            {
              src: "^/(?:llms\\.txt|AGENTS\\.md)$",
              headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Signal": contentSignalValue, "Access-Control-Allow-Origin": "*" },
              continue: true,
            },
            { handle: "filesystem" },
            { src: "^/(?:\\.well-known/.*|llms\\.txt|AGENTS\\.md|robots\\.txt|sitemap\\.xml)$", status: 404 },
          ],
        }, null, 2) + "\n",
      }
    : {
        path: "_headers",
        content: [
          `/*\n  Link: ${linkHeaderVal}\n  Content-Signal: ${contentSignalValue}`,
          ...(ardEntries.length > 0
            ? [
                `/.well-known/ard.json\n  Content-Type: application/ard+json; charset=utf-8\n  Access-Control-Allow-Origin: *`,
                `/.well-known/ai-catalog.json\n  Content-Type: application/ai-catalog+json; charset=utf-8\n  Access-Control-Allow-Origin: *`,
              ]
            : []),
          `/.well-known/api-catalog\n  Content-Type: application/linkset+json; charset=utf-8\n  Access-Control-Allow-Origin: *`,
          ...(hasMcp
            ? [`/.well-known/mcp/server-card.json\n  Content-Type: application/mcp-server-card+json; charset=utf-8\n  Access-Control-Allow-Origin: *`]
            : []),
          `/llms.txt\n  Content-Type: text/markdown; charset=utf-8\n  Access-Control-Allow-Origin: *`,
          `/AGENTS.md\n  Content-Type: text/markdown; charset=utf-8\n  Access-Control-Allow-Origin: *`,
        ].join("\n\n") + "\n",
      };

  const files = [
    ...(ardEntries.length > 0
      ? [
          { path: ".well-known/ard.json", content: ardJson },
          { path: ".well-known/ai-catalog.json", content: ardJson },
        ]
      : []),
    { path: ".well-known/api-catalog", content: apiCatalogJson },
    ...(hasMcp ? [{ path: ".well-known/mcp/server-card.json", content: mcpCardJson }] : []),
    ...(hasA2a ? [{ path: ".well-known/agent-card.json", content: agentCardJson }] : []),
    { path: "llms.txt", content: llmsTxt },
    { path: "AGENTS.md", content: agentsMd },
    { path: "robots.txt", content: robotsTxt },
    headersFile,
  ];

  return { ok: true, domain: dom, files };
}

// --- Zero-dependency Pure-JS ZIP Writer (Method 0: STORE) with real DOS UTC timestamps ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date = new Date()) {
  const y = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  const hh = date.getUTCHours();
  const mm = date.getUTCMinutes();
  const ss = Math.floor(date.getUTCSeconds() / 2);
  const dosDate = ((y - 1980) << 9) | (m << 5) | d;
  const dosTime = (hh << 11) | (mm << 5) | ss;
  return { dosTime, dosDate };
}

export function createZipBytes(files, now = new Date()) {
  const enc = new TextEncoder();
  const { dosTime, dosDate } = toDosDateTime(now);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.path);
    const dataBytes = typeof f.content === "string" ? enc.encode(f.content) : f.content;
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    localParts.push(local, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}
