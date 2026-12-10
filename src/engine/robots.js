/**
 * RFC 9309 AI Crawler robots.txt Effective-Rule Simulator + Content-Signal & Agentmap Builder.
 * Uses a mathematically O(n*m) iterative wildcard matcher (zero RegExp backtracking / zero ReDoS).
 */

import { MAX_TEXT_BYTES, utf8Bytes } from "./security.js";

export const AI_BOTS = [
  { token: "OAI-SearchBot", org: "OpenAI", role: "search", desc: "Indexes pages for ChatGPT Search citations" },
  { token: "ChatGPT-User", org: "OpenAI", role: "live_fetch", desc: "On-demand user-triggered browsing in ChatGPT" },
  { token: "PerplexityBot", org: "Perplexity", role: "search", desc: "Indexes web pages for Perplexity search" },
  { token: "Perplexity-User", org: "Perplexity", role: "live_fetch", desc: "Live user-triggered fetches from Perplexity" },
  { token: "Claude-SearchBot", org: "Anthropic", role: "search", desc: "Search indexing for Claude web search" },
  { token: "Claude-User", org: "Anthropic", role: "live_fetch", desc: "Live user-triggered URL fetches in Claude" },
  { token: "DuckAssistBot", org: "DuckDuckGo", role: "search", desc: "Live answer retrieval for DuckAssist" },
  { token: "MistralAI-User", org: "Mistral", role: "live_fetch", desc: "User-triggered fetches in Le Chat" },
  { token: "Applebot", org: "Apple", role: "search", desc: "Siri / Spotlight / Apple search indexing" },
  { token: "Googlebot", org: "Google", role: "search", desc: "Google Search & AI Overviews indexing" },
  { token: "GPTBot", org: "OpenAI", role: "training", desc: "Model training crawler (separate from OAI-SearchBot)" },
  { token: "ClaudeBot", org: "Anthropic", role: "training", desc: "Anthropic bulk web crawler" },
  { token: "Google-Extended", org: "Google", role: "training", desc: "Controls Gemini training/grounding opt-out (does not block Google Search)" },
  { token: "Applebot-Extended", org: "Apple", role: "training", desc: "Controls Apple Intelligence training opt-out" },
  { token: "CCBot", org: "Common Crawl", role: "training", desc: "Open web corpus widely used for LLM pretraining" },
  { token: "Bytespider", org: "ByteDance", role: "training", desc: "ByteDance LLM / search crawler" },
  { token: "Meta-ExternalAgent", org: "Meta", role: "training", desc: "Meta AI training and indexing crawler" },
  { token: "Amazonbot", org: "Amazon", role: "training", desc: "Alexa / Amazon AI indexing & training" },
  { token: "cohere-ai", org: "Cohere", role: "training", desc: "Cohere retrieval & training crawler" },
  { token: "Diffbot", org: "Diffbot", role: "training", desc: "Structured knowledge-graph scraper" },
];

/**
 * ReDoS-proof O(n*m) RFC 9309 wildcard matcher (* matches 0+ chars, trailing $ anchors end).
 * Collapses consecutive '*' and uses standard two-pointer star-backtracking.
 */
export function matchRobotsPattern(pattern, targetPath) {
  if (!pattern) return false;
  const anchoredEnd = pattern.endsWith("$");
  const rawPat = anchoredEnd ? pattern.slice(0, -1) : pattern;
  // Collapse consecutive wildcards and append implicit trailing '*' when unanchored
  const pat = rawPat.replace(/\*+/g, "*") + (anchoredEnd ? "" : "*");
  const text = String(targetPath || "");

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
  let bestLen = -1;
  let matchingRules = [];
  let matchedAgent = null;

  for (const g of groups) {
    let groupBest = -1;
    let groupAgent = null;
    for (const ua of g.agents) {
      if (ua === "*") {
        if (groupBest < 0) {
          groupBest = 0;
          groupAgent = "*";
        }
      } else if (tokenLower.startsWith(ua) && ua.length > groupBest) {
        groupBest = ua.length;
        groupAgent = ua;
      }
    }
    if (groupBest > bestLen) {
      bestLen = groupBest;
      matchingRules = [...g.rules];
      matchedAgent = groupAgent;
    } else if (groupBest === bestLen && groupBest >= 0) {
      matchingRules.push(...g.rules);
    }
  }

  if (bestLen < 0) {
    return { allowed: true, matchedAgent: "(none — default allow)", matchedRule: null };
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
      const len = r.pattern.length;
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
  const path = targetPath.startsWith("/") ? targetPath : "/" + targetPath;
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
    lines.push(`Agentmap: https://${domain}/.well-known/ard.json`);
  }
  if (includeSitemap) {
    lines.push(`Sitemap: https://${domain}/sitemap.xml`);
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
