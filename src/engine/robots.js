/**
 * RFC 9309 AI Crawler robots.txt Effective-Rule Simulator + Content-Signal & Agentmap Builder.
 * - Exact case-insensitive RFC 9309 product token matching (never prefix-hijacks sibling bots)
 * - ReDoS-proof O(n*m) iterative wildcard matcher
 * - Percent-decoding & full-URL path normalization
 * - Domain sanitization preventing https://https:// and CRLF directive injection
 */

import { MAX_TEXT_BYTES, normalizeDomain, utf8Bytes } from "./security.js";

export const AI_BOTS = [
  // Live Search & Retrieval
  { token: "OAI-SearchBot", org: "OpenAI", role: "search", mayIgnoreRobots: false, desc: "Indexes pages for ChatGPT Search citations" },
  { token: "OAI-AdsBot", org: "OpenAI", role: "search", mayIgnoreRobots: false, desc: "Checks landing pages for OpenAI ad quality" },
  { token: "ChatGPT-User", org: "OpenAI", role: "live_fetch", mayIgnoreRobots: true, desc: "On-demand user-triggered browsing in ChatGPT (may bypass robots.txt on explicit user request)" },
  { token: "PerplexityBot", org: "Perplexity", role: "search", mayIgnoreRobots: false, desc: "Indexes web pages for Perplexity search" },
  { token: "Perplexity-User", org: "Perplexity", role: "live_fetch", mayIgnoreRobots: true, desc: "Live user-triggered fetches from Perplexity (may bypass robots.txt on explicit user request)" },
  { token: "Claude-SearchBot", org: "Anthropic", role: "search", mayIgnoreRobots: false, desc: "Search indexing for Claude web search" },
  { token: "Claude-User", org: "Anthropic", role: "live_fetch", mayIgnoreRobots: true, desc: "Live user-triggered URL fetches in Claude (may bypass robots.txt on explicit user request)" },
  { token: "Claude-Agent", org: "Anthropic", role: "live_fetch", mayIgnoreRobots: true, desc: "Autonomous user-delegated agent browsing in Claude" },
  { token: "DuckAssistBot", org: "DuckDuckGo", role: "search", mayIgnoreRobots: false, desc: "Live answer retrieval for DuckAssist" },
  { token: "MistralAI-User", org: "Mistral", role: "live_fetch", mayIgnoreRobots: true, desc: "User-triggered fetches in Le Chat (may bypass robots.txt on explicit user request)" },
  { token: "Meta-WebIndexer", org: "Meta", role: "search", mayIgnoreRobots: false, desc: "Meta AI search indexing crawler" },
  { token: "Meta-ExternalFetcher", org: "Meta", role: "live_fetch", mayIgnoreRobots: true, desc: "User-initiated live fetcher for Meta AI (explicitly documents bypassing robots.txt)" },
  { token: "Applebot", org: "Apple", role: "search", mayIgnoreRobots: false, desc: "Siri / Spotlight / Apple search indexing" },
  { token: "Googlebot", org: "Google", role: "search", mayIgnoreRobots: false, desc: "Google Search & AI Overviews indexing" },
  // Training & Bulk Crawlers
  { token: "GPTBot", org: "OpenAI", role: "training", mayIgnoreRobots: false, desc: "Model training crawler (separate from OAI-SearchBot)" },
  { token: "ClaudeBot", org: "Anthropic", role: "training", mayIgnoreRobots: false, desc: "Anthropic bulk web crawler" },
  { token: "Google-Extended", org: "Google", role: "training", mayIgnoreRobots: false, desc: "Controls Gemini training/grounding opt-out (does not block Google Search)" },
  { token: "Applebot-Extended", org: "Apple", role: "training", mayIgnoreRobots: false, desc: "Controls Apple Intelligence training opt-out" },
  { token: "CCBot", org: "Common Crawl", role: "training", mayIgnoreRobots: false, desc: "Open web corpus widely used for LLM pretraining" },
  { token: "Bytespider", org: "ByteDance", role: "training", mayIgnoreRobots: false, desc: "ByteDance LLM / search crawler" },
  { token: "Meta-ExternalAgent", org: "Meta", role: "training", mayIgnoreRobots: false, desc: "Meta AI training and indexing crawler" },
  { token: "Amazonbot", org: "Amazon", role: "training", mayIgnoreRobots: false, desc: "Alexa / Amazon AI indexing & training" },
  { token: "cohere-ai", org: "Cohere", role: "training", mayIgnoreRobots: false, desc: "Cohere retrieval & training crawler" },
  { token: "Diffbot", org: "Diffbot", role: "training", mayIgnoreRobots: false, desc: "Structured knowledge-graph scraper" },
];

/**
 * Normalize a pasted path OR full URL and decode unreserved/UTF-8 percent-encodings per RFC 9309 §2.2.2.
 */
function normalizeTargetPath(rawPath) {
  let s = String(rawPath || "/").trim();
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      s = `${u.pathname}${u.search}`;
    } catch {
      // fall through
    }
  }
  if (!s.startsWith("/")) s = "/" + s;
  return safePercentDecode(s);
}

function safePercentDecode(str) {
  try {
    return decodeURI(str).replace(/%20/gi, " ");
  } catch {
    return str.replace(/%([0-9a-fA-F]{2})/g, (m, hex) => {
      const code = parseInt(hex, 16);
      // Decode unreserved & printable non-delim ASCII safely
      return code >= 0x20 && code <= 0x7e && code !== 0x2f && code !== 0x3f && code !== 0x23 ? String.fromCharCode(code) : m;
    });
  }
}

/**
 * ReDoS-proof O(n*m) RFC 9309 wildcard matcher (* matches 0+ chars, trailing $ anchors end).
 */
export function matchRobotsPattern(pattern, targetPath) {
  if (!pattern) return false;
  const normPat = safePercentDecode(pattern);
  const anchoredEnd = normPat.endsWith("$");
  const rawPat = anchoredEnd ? normPat.slice(0, -1) : normPat;
  const pat = rawPat.replace(/\*+/g, "*") + (anchoredEnd ? "" : "*");
  const text = safePercentDecode(String(targetPath || ""));

  let pi = 0;
  let ti = 0;
  let starIdx = -1;
  let matchIdx = 0;

  while (ti < text.length) {
    if (pi < pat.length && pat[pi] === text[ti]) {
      pi += 1;
      ti += 1;
    } else if (pi < pat.length && pat[pi] === "*") {
      starIdx = pi;
      matchIdx = ti;
      pi += 1;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      matchIdx += 1;
      ti = matchIdx;
    } else {
      return false;
    }
  }
  while (pi < pat.length && pat[pi] === "*") pi += 1;
  return pi === pat.length;
}

function parseRobotsGroups(raw) {
  const lines = String(raw || "").replace(/\r\n?/g, "\n").split("\n");
  const groups = [];
  const sitemaps = [];
  const agentmaps = [];
  const contentSignals = [];
  const warnings = [];
  let current = null;
  let seenRuleInGroup = false;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const stripped = lines[i].replace(/#.*$/, "").trim();
    if (!stripped) continue;
    const colon = stripped.indexOf(":");
    if (colon === -1) {
      warnings.push({ code: "MALFORMED_LINE", line: lineNo, message: `Line ${lineNo}: missing ':' separator.` });
      continue;
    }
    const field = stripped.slice(0, colon).trim().toLowerCase();
    const val = stripped.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || seenRuleInGroup) {
        current = { agents: [], rules: [], contentSignals: [] };
        groups.push(current);
        seenRuleInGroup = false;
      }
      current.agents.push(val.toLowerCase());
    } else if (field === "allow" || field === "disallow") {
      if (!current) {
        warnings.push({ code: "RULE_BEFORE_UA", line: lineNo, message: `Line ${lineNo}: ${field} appears before any User-agent.` });
        continue;
      }
      seenRuleInGroup = true;
      current.rules.push({ type: field, pattern: val, line: lineNo });
    } else if (field === "content-signal") {
      contentSignals.push({ line: lineNo, value: val, agents: current ? [...current.agents] : ["*"] });
      if (current) {
        seenRuleInGroup = true;
        current.contentSignals.push(val);
      }
    } else if (field === "sitemap") {
      sitemaps.push(val);
    } else if (field === "agentmap") {
      agentmaps.push(val);
    }
  }
  return { groups, sitemaps, agentmaps, contentSignals, warnings };
}

function evaluateBotOnPath(groups, botToken, targetPath) {
  const tokenLower = botToken.toLowerCase();
  // RFC 9309 §2.2.1: exact case-insensitive product token match; fallback to "*" wildcard group
  let exactRules = [];
  let wildcardRules = [];
  let matchedExact = false;
  let matchedWildcard = false;

  for (const g of groups) {
    if (g.agents.includes(tokenLower)) {
      matchedExact = true;
      exactRules.push(...g.rules);
    }
    if (g.agents.includes("*")) {
      matchedWildcard = true;
      wildcardRules.push(...g.rules);
    }
  }

  const matchingRules = matchedExact ? exactRules : (matchedWildcard ? wildcardRules : null);
  const matchedAgent = matchedExact ? tokenLower : (matchedWildcard ? "*" : "(none — default allow)");

  if (!matchingRules) {
    return { allowed: true, matchedAgent, matchedRule: null };
  }

  let winningRule = null;
  let winningLen = -1;
  for (const r of matchingRules) {
    if (r.pattern === "") {
      if (r.type === "disallow" && winningLen < 0) {
        winningRule = { ...r, effective: "allow" };
        winningLen = 0;
      }
      continue;
    }
    if (matchRobotsPattern(r.pattern, targetPath)) {
      const len = safePercentDecode(r.pattern).length;
      if (len > winningLen || (len === winningLen && r.type === "allow")) {
        winningLen = len;
        winningRule = { ...r, effective: r.type };
      }
    }
  }

  const allowed = !winningRule || winningRule.effective === "allow";
  return { allowed, matchedAgent, matchedRule: winningRule };
}

export function simulateRobots(rawText, targetPath = "/") {
  const text = String(rawText || "");
  const bytes = utf8Bytes(text);
  if (bytes > MAX_TEXT_BYTES) {
    return { ok: false, code: "PAYLOAD_TOO_LARGE", message: `robots.txt exceeds ${MAX_TEXT_BYTES} bytes.` };
  }
  const path = normalizeTargetPath(targetPath);
  const parsed = parseRobotsGroups(text);
  const warnings = [...parsed.warnings];

  if (bytes > 500 * 1024) {
    warnings.push({ code: "RFC9309_SIZE_CAP", message: "Exceeds RFC 9309 500 KiB limit; crawlers truncate beyond 500 KiB." });
  }
  if (/^#\s*BEGIN Cloudflare Managed content/mi.test(text)) {
    warnings.push({
      code: "CLOUDFLARE_MANAGED_ROBOTS",
      message: "Cloudflare Managed robots.txt block detected! Check Cloudflare Dashboard -> AI Audit / Bot Fight Mode, which can prepend Disallow: / for AI bots even if your app allows them.",
    });
  }

  const results = AI_BOTS.map((bot) => {
    const verdict = evaluateBotOnPath(parsed.groups, bot.token, path);
    return {
      ...bot,
      allowed: verdict.allowed,
      matchedAgent: verdict.matchedAgent,
      matchedRule: verdict.matchedRule
        ? `${verdict.matchedRule.type === "allow" ? "Allow" : "Disallow"}: ${verdict.matchedRule.pattern} (L${verdict.matchedRule.line})`
        : "default allow",
    };
  });

  const blockedSearch = results.filter((r) => (r.role === "search" || r.role === "live_fetch") && !r.allowed);
  if (blockedSearch.length > 0) {
    warnings.push({
      code: "AI_SEARCH_BLOCKED",
      message: `${blockedSearch.length} AI search/live-fetch bot(s) are BLOCKED on ${path}: ${blockedSearch.map((b) => b.token).join(", ")}.`,
    });
  }

  const blockedMayIgnore = results.filter((r) => !r.allowed && r.mayIgnoreRobots);
  if (blockedMayIgnore.length > 0) {
    warnings.push({
      code: "FETCHERS_MAY_IGNORE_ROBOTS",
      message: `Advisory: ${blockedMayIgnore.map((b) => b.token).join(", ")} are user-triggered live fetchers that may bypass robots.txt on explicit user requests — enforce access at WAF/auth layer if sensitive.`,
    });
  }

  return {
    ok: true,
    bytes,
    path,
    sitemaps: parsed.sitemaps,
    agentmaps: parsed.agentmaps,
    contentSignals: parsed.contentSignals,
    warnings,
    results,
    summary: {
      allowed: results.filter((r) => r.allowed).length,
      blocked: results.filter((r) => !r.allowed).length,
      searchAllowed: results.filter((r) => r.role === "search" && r.allowed).length,
      trainingBlocked: results.filter((r) => r.role === "training" && !r.allowed).length,
    },
  };
}

export function generateRobotsTxt({
  domain = "example.com",
  allowSearch = true,
  allowLiveFetch = true,
  allowTraining = false,
  includeContentSignal = true,
  includeAgentmap = true,
  includeSitemap = true,
} = {}) {
  // Take first line only and normalize domain to prevent https://https:// and CRLF directive injection
  const firstLine = String(domain || "").split(/[\r\n]/)[0];
  const cleanDom = normalizeDomain(firstLine) || "example.com";

  const lines = [
    `# Generated locally by agenticresources.dev/robots-ai/`,
    `# Spec reference: https://agenticweb.wiki/protocols/ai-crawler-tokens-robots/`,
    "",
  ];
  if (includeContentSignal) {
    lines.push("User-agent: *");
    lines.push(`Content-Signal: ai-train=${allowTraining ? "yes" : "no"}, search=${allowSearch ? "yes" : "no"}, ai-input=${allowLiveFetch ? "yes" : "no"}`);
    lines.push("Allow: /");
    lines.push("");
  } else {
    lines.push("User-agent: *");
    lines.push("Allow: /");
    lines.push("");
  }

  const byRole = {
    search: AI_BOTS.filter((b) => b.role === "search" && b.token !== "Googlebot" && b.token !== "Applebot"),
    live_fetch: AI_BOTS.filter((b) => b.role === "live_fetch"),
    training: AI_BOTS.filter((b) => b.role === "training"),
  };

  lines.push(`# AI Search & Citation Crawlers (${allowSearch ? "Allowed" : "Blocked"})`);
  for (const b of byRole.search) lines.push(`User-agent: ${b.token}`);
  lines.push(allowSearch ? "Allow: /" : "Disallow: /");
  lines.push("");

  lines.push(`# Live User-Triggered Agent Fetchers (${allowLiveFetch ? "Allowed" : "Blocked"})`);
  for (const b of byRole.live_fetch) lines.push(`User-agent: ${b.token}`);
  lines.push(allowLiveFetch ? "Allow: /" : "Disallow: /");
  lines.push("");

  lines.push(`# Model Training Crawlers (${allowTraining ? "Allowed" : "Blocked"})`);
  for (const b of byRole.training) lines.push(`User-agent: ${b.token}`);
  lines.push(allowTraining ? "Allow: /" : "Disallow: /");
  lines.push("");

  if (includeAgentmap) {
    lines.push(`Agentmap: https://${cleanDom}/.well-known/ard.json`);
  }
  if (includeSitemap) {
    lines.push(`Sitemap: https://${cleanDom}/sitemap.xml`);
  }
  return lines.join("\n") + "\n";
}

export const SAMPLE_BROKEN_ROBOTS = `# BEGIN Cloudflare Managed content
User-agent: GPTBot
Disallow: /

User-agent: PerplexityBot
Disallow: /

User-agent: ClaudeBot
Disallow: /
# END Cloudflare Managed content

User-agent: *
Allow: /
Sitemap: https://example.com/sitemap.xml
`;
