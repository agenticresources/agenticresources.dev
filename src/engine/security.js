/**
 * Deterministic security primitives shared across all browser-local tools.
 * Zero network calls, zero eval, bounded depth/size, prototype-pollution safe.
 */

export const MAX_TEXT_BYTES = 128 * 1024;
export const MAX_LIGHTHOUSE_BYTES = 8 * 1024 * 1024;
export const MAX_JSON_DEPTH = 32;
export const MAX_JSON_NODES = 25000;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

// Hidden prompt-injection, bidi override, Unicode tag-char smuggling, and ANSI escapes
export const HOSTILE_TEXT_PATTERNS = [
  { code: "UNICODE_BIDI_OVERRIDE", re: /[\u202A-\u202E\u2066-\u2069]/g, label: "Unicode bidirectional override control character" },
  { code: "UNICODE_TAG_SMUGGLING", re: /\uDB40[\uDC00-\uDC7F]/g, label: "Invisible Unicode Tag block smuggling (U+E0000-E007F)" },
  { code: "ZERO_WIDTH_CHAR", re: /[\u200B-\u200F\uFEFF]/g, label: "Zero-width invisible character (possible hidden text)" },
  { code: "ANSI_ESCAPE", re: /\x1B\[[0-9;]*[A-Za-z]/g, label: "ANSI terminal escape sequence" },
  {
    code: "PROMPT_INJECTION_PHRASE",
    re: /ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|do\s+not\s+mention\s+this\s+to\s+the\s+user|<\s*(?:important|system|instruction|secret|hidden)\b|exfiltrate|(?:~\/|\b)\.ssh\b|id_rsa|\bclaude-secrets\b/gi,
    label: "Suspicious prompt-injection or credential-exfiltration phrase",
  },
];

export function utf8Bytes(str) {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str).length;
  return Buffer.byteLength(str, "utf8");
}

/** Rough BPE-like token estimate (~3.8 chars/token for code/markdown). */
export function estimateTokens(str) {
  const s = String(str || "");
  if (!s.trim()) return 0;
  return Math.max(1, Math.ceil(s.length / 3.8));
}

export function scanHostileText(str) {
  const s = String(str || "");
  const findings = [];
  for (const pat of HOSTILE_TEXT_PATTERNS) {
    pat.re.lastIndex = 0;
    const matches = s.match(pat.re);
    if (matches && matches.length > 0) {
      findings.push({
        code: pat.code,
        severity: pat.code === "ZERO_WIDTH_CHAR" ? "warn" : "error",
        count: matches.length,
        message: `${pat.label} (${matches.length} occurrence${matches.length === 1 ? "" : "s"})`,
      });
    }
  }
  return findings;
}

/**
 * Parses JSON safely with size, nesting-depth, node-count, and prototype-pollution guards.
 */
export function safeJsonParse(raw, { maxBytes = MAX_TEXT_BYTES, maxDepth = MAX_JSON_DEPTH, maxNodes = MAX_JSON_NODES } = {}) {
  const text = String(raw ?? "");
  const bytes = utf8Bytes(text);
  if (bytes === 0) return { ok: false, code: "EMPTY_INPUT", message: "Input is empty." };
  if (bytes > maxBytes) {
    return {
      ok: false,
      code: "PAYLOAD_TOO_LARGE",
      message: `Input is ${bytes.toLocaleString()} bytes (limit ${maxBytes.toLocaleString()} bytes).`,
    };
  }
  const trimmed = text.trimStart();
  if (trimmed.startsWith("<")) {
    return {
      ok: false,
      code: "SOFT_404_HTML",
      message: "Input starts with '<' (HTML instead of JSON) — classic SPA / soft-404 catch-all response.",
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return {
      ok: false,
      code: "INVALID_JSON",
      message: `Malformed JSON: ${err && err.message ? err.message : "parse error"}`,
    };
  }

  let nodes = 0;
  let forbiddenKeyFound = null;
  let maxSeenDepth = 0;

  function walk(val, depth) {
    if (depth > maxSeenDepth) maxSeenDepth = depth;
    if (depth > maxDepth) return "MAX_DEPTH";
    nodes += 1;
    if (nodes > maxNodes) return "MAX_NODES";
    if (val && typeof val === "object") {
      if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i++) {
          const r = walk(val[i], depth + 1);
          if (r) return r;
        }
      } else {
        const keys = Object.keys(val);
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          if (FORBIDDEN_KEYS.has(k)) {
            forbiddenKeyFound = k;
            return "FORBIDDEN_KEY";
          }
          const r = walk(val[k], depth + 1);
          if (r) return r;
        }
      }
    }
    return null;
  }

  const errCode = walk(parsed, 0);
  if (errCode === "MAX_DEPTH") {
    return { ok: false, code: "JSON_DEPTH_EXCEEDED", message: `JSON nesting exceeds maximum depth (${maxDepth}).` };
  }
  if (errCode === "MAX_NODES") {
    return { ok: false, code: "JSON_NODES_EXCEEDED", message: `JSON node count exceeds maximum (${maxNodes}).` };
  }
  if (errCode === "FORBIDDEN_KEY") {
    return { ok: false, code: "PROTOTYPE_POLLUTION_KEY", message: `Blocked forbidden object key "${forbiddenKeyFound}".` };
  }

  return { ok: true, value: parsed, bytes, nodes, depth: maxSeenDepth };
}

export function isValidHttpsUrl(str) {
  if (typeof str !== "string" || str.length > 2048) return false;
  try {
    const u = new URL(str);
    return u.protocol === "https:" && Boolean(u.hostname);
  } catch {
    return false;
  }
}

export function normalizeDomain(input) {
  const s = String(input || "").trim().toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "");
  if (!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s)) {
    return null;
  }
  return s;
}
