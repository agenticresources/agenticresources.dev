/**
 * All-in-One Agent-Ready Stack Bundle Builder + Zero-Dependency Pure-JS ZIP Writer (Store mode).
 * Generates a synchronized set of /.well-known/ manifests, robots.txt, llms.txt, and host headers.
 */

import { generateRobotsTxt } from "./robots.js";
import { isValidHttpsUrl, normalizeDomain } from "./security.js";

export function buildAgentStackFiles({
  domain = "example.com",
  siteName = "Example",
  description = "API and documentation surface for AI agents.",
  siteType = "saas",
  mcpUrl = "",
  allowTraining = false,
  hostPlatform = "cloudflare",
} = {}) {
  const dom = normalizeDomain(domain) || "example.com";
  const name = String(siteName || dom).trim().slice(0, 100);
  const desc = String(description || "Agent-ready site.").trim().slice(0, 300);
  const validMcp = mcpUrl && isValidHttpsUrl(mcpUrl) ? mcpUrl : `https://${dom}/mcp`;
  const hasMcp = Boolean(mcpUrl && isValidHttpsUrl(mcpUrl)) || siteType === "saas";
  const today = new Date().toISOString().slice(0, 10);

  const ardEntries = [
    {
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: `urn:air:${dom}:docs:llms-txt`,
      displayName: `${name} LLM Documentation Index`,
      type: "text/markdown",
      url: `https://${dom}/llms.txt`,
      description: desc,
      representativeQueries: [
        `What does ${name} offer?`,
        `Where is the ${name} documentation for AI agents?`,
      ],
      updatedAt: `${today}T00:00:00Z`,
    },
  ];

  if (hasMcp) {
    ardEntries.push({
      "@context": "https://agenticresourcediscovery.org/context/v1",
      identifier: `urn:air:${dom}:mcp:server`,
      displayName: `${name} MCP Server`,
      type: "application/mcp-server-card+json",
      url: `https://${dom}/.well-known/mcp/server-card.json`,
      description: `Model Context Protocol server for ${name}.`,
      representativeQueries: [
        `Connect to ${name} over MCP`,
        `What MCP tools does ${name} expose?`,
      ],
      updatedAt: `${today}T00:00:00Z`,
    });
  }

  const ardJson = JSON.stringify({
    specVersion: "0.91",
    host: {
      displayName: name,
      identifier: `did:web:${dom}`,
      documentationUrl: `https://${dom}/`,
    },
    entries: ardEntries,
  }, null, 2) + "\n";

  const mcpCardJson = JSON.stringify({
    $schema: "https://modelcontextprotocol.io/schemas/server-card/v1.json",
    serverInfo: { name: dom, title: `${name} MCP`, version: "1.0.0" },
    transport: { type: "streamable-http", endpoint: validMcp },
    capabilities: { tools: {}, resources: {} },
    documentationUrl: `https://${dom}/`,
  }, null, 2) + "\n";

  const agentCardJson = JSON.stringify({
    name: `${name} Agent`,
    description: desc,
    version: "1.0.0",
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

  const llmsTxt = [
    `# ${name}`,
    "",
    `> ${desc}`,
    "",
    "## Agent Discovery & Endpoints",
    `- [ARD Manifest](https://${dom}/.well-known/ard.json): Machine-readable Agentic Resource Discovery v0.91 catalog`,
    ...(hasMcp ? [`- [MCP Server Card](https://${dom}/.well-known/mcp/server-card.json): Model Context Protocol endpoint (${validMcp})`] : []),
    `- [A2A Agent Card](https://${dom}/.well-known/agent-card.json): Agent2Agent v1.0 descriptor`,
    `- [Robots & AI Crawler Policy](https://${dom}/robots.txt): Crawler permissions and Content-Signal`,
    "",
  ].join("\n");

  const robotsTxt = generateRobotsTxt({
    domain: dom,
    allowSearch: true,
    allowLiveFetch: true,
    allowTraining,
    includeContentSignal: true,
    includeAgentmap: true,
    includeSitemap: true,
  });

  const headersFile = hostPlatform === "vercel"
    ? {
        path: "vercel.json",
        content: JSON.stringify({
          headers: [
            { source: "/.well-known/ard.json", headers: [{ key: "Content-Type", value: "application/ard+json; charset=utf-8" }, { key: "Access-Control-Allow-Origin", value: "*" }] },
            { source: "/.well-known/ai-catalog.json", headers: [{ key: "Content-Type", value: "application/ai-catalog+json; charset=utf-8" }, { key: "Access-Control-Allow-Origin", value: "*" }] },
            { source: "/llms.txt", headers: [{ key: "Content-Type", value: "text/markdown; charset=utf-8" }] },
          ],
        }, null, 2) + "\n",
      }
    : {
        path: "_headers",
        content: `/*\n  Link: </.well-known/ard.json>; rel="ard"\n\n/.well-known/ard.json\n  Content-Type: application/ard+json; charset=utf-8\n  Access-Control-Allow-Origin: *\n\n/.well-known/ai-catalog.json\n  Content-Type: application/ai-catalog+json; charset=utf-8\n  Access-Control-Allow-Origin: *\n\n/llms.txt\n  Content-Type: text/markdown; charset=utf-8\n`,
      };

  const files = [
    { path: ".well-known/ard.json", content: ardJson },
    { path: ".well-known/ai-catalog.json", content: ardJson },
    ...(hasMcp ? [{ path: ".well-known/mcp/server-card.json", content: mcpCardJson }] : []),
    { path: ".well-known/agent-card.json", content: agentCardJson },
    { path: "llms.txt", content: llmsTxt },
    { path: "robots.txt", content: robotsTxt },
    headersFile,
  ];

  return { domain: dom, files };
}

// --- Zero-dependency Pure-JS ZIP Writer (Method 0: STORE) ---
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

export function createZipBytes(files) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.path);
    const dataBytes = typeof f.content === "string" ? enc.encode(f.content) : f.content;
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true);         // Version needed
    lv.setUint16(6, 0x0800, true);     // UTF-8 flag
    lv.setUint16(8, 0, true);          // Method 0 (store)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    localParts.push(local, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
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
