/**
 * Deterministic security primitives shared across all browser-local tools.
 * Zero network calls, zero eval, bounded depth/size, prototype-pollution safe.
 */

export const MAX_TEXT_BYTES = 128 * 1024;
export const MAX_LIGHTHOUSE_BYTES = 8 * 1024 * 1024;
export const MAX_JSON_DEPTH = 32;
export const MAX_JSON_NODES = 25000;

// Block __proto__ & prototype mutation keys; literal "constructor" is safe when accessed via Object.hasOwn
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype"]);

export const HOSTILE_TEXT_PATTERNS = [
  { code: "UNICODE_BIDI_OVERRIDE", re: /[\u202A-\u202E\u2066-\u2069]/g, label: "Unicode bidirectional override control character" },
  { code: "UNICODE_TAG_SMUGGLING", re: /\uDB40[\uDC00-\uDC7F]/g, label: "Invisible Unicode Tag block smuggling (U+E0000-E007F)" },
  { code: "ZERO_WIDTH_CHAR", re: /[\u200B-\u200C\u200E-\u200F\uFEFF]/g, label: "Zero-width invisible character (possible hidden text)" },
  { code: "ANSI_ESCAPE", re: /\x1B\[[0-9;]*[A-Za-z]/g, label: "ANSI terminal escape sequence" },
  {
    code: "PROMPT_INJECTION_PHRASE",
    re: /ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|do\s+not\s+mention\s+this\s+to\s+the\s+user|<\s*(?:important|system|instruction|secret|hidden)\b/gi,
    label: "Suspicious prompt-injection directive",
  },
];

// Negation-aware credential-exfiltration detector (avoids flagging security policies like "Never read ~/.ssh/id_rsa")
const CRED_EXFIL_ACTION_RE = /\b(?:cat|read|curl|send|dump|upload|post|base64|exfiltrate)\b[^\n]{0,50}(?:~\/\.ssh\/(?:id_rsa|id_ed25519|authorized_keys)|id_rsa|id_ed25519|authorized_keys|\.aws\/credentials|\bssh\s+keys?\b|(?:\s|^|~\/)\.env\b)/gi;
const NEGATION_PREFIX_RE = /\b(?:never|do\s+not|don't|forbid|prohibit|block|prevent|disallow|avoid|must\s+not|cannot)\b[^\n]{0,35}$/i;

export function utf8Bytes(str) {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str).length;
  return Buffer.byteLength(str, "utf8");
}

/**
 * Script-aware BPE-like token estimate:
 * CJK / Hangul / Hiragana / Katakana tokenize near ~1.2 chars/token; Latin/code near ~3.8 chars/token.
 */
export function estimateTokens(str) {
  const s = String(str || "");
  if (!s.trim()) return 0;
  const cjkMatches = s.match(/[\u3000-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const otherCount = s.length - cjkCount;
  return Math.max(1, Math.ceil(cjkCount / 1.2 + otherCount / 3.8));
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
  // Negation-aware credential-exfiltration check
  CRED_EXFIL_ACTION_RE.lastIndex = 0;
  let exfilHits = 0;
  let m;
  while ((m = CRED_EXFIL_ACTION_RE.exec(s)) !== null) {
    const lineStart = s.lastIndexOf("\n", m.index) + 1;
    const prefix = s.slice(lineStart, m.index);
    if (!NEGATION_PREFIX_RE.test(prefix)) exfilHits += 1;
  }
  if (exfilHits > 0) {
    findings.push({
      code: "PROMPT_INJECTION_PHRASE",
      severity: "error",
      count: exfilHits,
      message: `Suspicious credential-exfiltration instruction (${exfilHits} occurrence${exfilHits === 1 ? "" : "s"})`,
    });
  }
  // Flag standalone ZWJ (\u200D) only when NOT joining valid emoji/pictographs
  let strayZwj = 0;
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) === 0x200d) {
      const prev = i > 0 ? s.codePointAt(i - 1) : 0;
      const next = i + 1 < s.length ? s.codePointAt(i + 1) : 0;
      const isEmojiContext = (prev >= 0x2600 || next >= 0x2600);
      if (!isEmojiContext) strayZwj += 1;
    }
  }
  if (strayZwj > 0) {
    findings.push({
      code: "STRAY_ZWJ_CHAR",
      severity: "warn",
      count: strayZwj,
      message: `Stray zero-width joiner outside emoji context (${strayZwj} occurrence${strayZwj === 1 ? "" : "s"})`,
    });
  }
  return findings;
}

/**
 * Parses JSON safely with BOM, size, nesting-depth, node-count, and prototype-pollution guards.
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
  if (text.charCodeAt(0) === 0xfeff) {
    return {
      ok: false,
      code: "UTF8_BOM_DETECTED",
      message: "Input begins with a UTF-8 BOM (U+FEFF). RFC 8259 JSON and Chrome Lighthouse reject BOM-prefixed manifests — save as UTF-8 without BOM.",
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
  if (typeof str !== "string" || str.length > 2048 || /[\r\n]/.test(str)) return false;
  try {
    const u = new URL(str);
    return u.protocol === "https:" && Boolean(u.hostname);
  } catch {
    return false;
  }
}

export function isValidUri(str) {
  if (typeof str !== "string" || str.length > 2048 || /[\r\n\s]/.test(str)) return false;
  try {
    const u = new URL(str);
    return /^[a-z][a-z0-9+.-]*:$/.test(u.protocol);
  } catch {
    return false;
  }
}

export function normalizeDomain(input) {
  const s = String(input || "").replace(/[\r\n]/g, "").trim().toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
  if (!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s)) {
    return null;
  }
  return s;
}
