/**
 * MCP OAuth 2.1 / July 2026 MCP Authorization Revision (2026-07-28)
 * RFC 9728 Protected Resource Metadata, RFC 8414 / OIDC Discovery,
 * multi-challenge 401/403 WWW-Authenticate (incl. insufficient_scope step-up),
 * and OAuth CIMD (SEP-991) Pre-Flight Debugger & CRLF-safe Config Generator.
 */

import { isValidHttpsUrl, normalizeDomain, safeJsonParse, scanHostileText } from "./security.js";

function checkUrlHygiene(rawUrl, fieldPath, errors) {
  if (typeof rawUrl !== "string") return;
  try {
    const u = new URL(rawUrl);
    if (u.username || u.password) {
      errors.push({ code: "URL_USERINFO_FORBIDDEN", path: fieldPath, message: `URL in \`${fieldPath}\` must not contain embedded userinfo (\`user:pass@\`).` });
    }
    // Check raw string BEFORE URL normalization removes dot-segments, including %2e/%2E and backslash forms
    const pathPart = rawUrl
      .replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "")
      .split(/[?#]/)[0]
      .replace(/\\/g, "/")
      .replace(/%2e/gi, ".");
    if (/(?:^|\/)\.\.?(?:\/|$)/.test(pathPart)) {
      errors.push({ code: "URL_DOT_SEGMENT_FORBIDDEN", path: fieldPath, message: `URL in \`${fieldPath}\` must not contain dot-segments (\`/./\`, \`/../\`, or \`%2e%2e\`).` });
    }
  } catch {
    // caller handles invalid URL
  }
}

/**
 * Splits a WWW-Authenticate header containing one or more challenges (e.g. Basic ..., Bearer ...)
 * and extracts the Bearer challenge parameters cleanly (quoted or unquoted).
 */
function parseBearerChallenges(rawHeader) {
  const lines = String(rawHeader || "").split(/\r?\n/).map((l) => l.replace(/^www-authenticate\s*:\s*/i, "").trim()).filter(Boolean);
  const full = lines.join(", ");
  // Find every `Bearer` challenge boundary (start of string or preceded by `,` outside quotes)
  const bearerChallenges = [];
  let inQuotes = false;
  const starts = [];
  for (let i = 0; i < full.length; i++) {
    const ch = full[i];
    if (ch === '"' && full[i - 1] !== "\\") inQuotes = !inQuotes;
    if (!inQuotes) {
      if ((i === 0 || full[i - 1] === ",") && /^\s*([A-Za-z][A-Za-z0-9!#$%&'*+\-.^_`|~]*)(?:\s|$)/.test(full.slice(i))) {
        const m = full.slice(i).match(/^\s*([A-Za-z][A-Za-z0-9!#$%&'*+\-.^_`|~]*)(?=\s|,|$)/);
        if (m) {
          // Skip param key=value tokens like `scope=...`
          const after = full.slice(i + m[0].length);
          if (!/^\s*=/.test(after)) {
            starts.push({ scheme: m[1].toLowerCase(), idx: i + m[0].length, rawStart: i });
          }
        }
      }
    }
  }

  for (let s = 0; s < starts.length; s++) {
    if (starts[s].scheme !== "bearer") continue;
    const end = s + 1 < starts.length ? starts[s + 1].rawStart : full.length;
    const slice = full.slice(starts[s].idx, end).replace(/,\s*$/, "");
    const params = new Map();
    const re = /([a-zA-Z0-9_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,]+))/g;
    let m;
    while ((m = re.exec(slice)) !== null) {
      params.set(m[1].toLowerCase(), m[2] !== undefined ? m[2] : m[3]);
    }
    bearerChallenges.push(params);
  }
  return bearerChallenges;
}

export function expectedRfc9728Path(resourceUrl) {
  try {
    const u = new URL(resourceUrl);
    const p = u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "");
    return `${u.origin}/.well-known/oauth-protected-resource${p}${u.search}`;
  } catch {
    return "";
  }
}

const ALLOWED_NATIVE_SCHEMES = new Set([
  "claude:", "cursor:", "vscode:", "vscode-insiders:", "windsurf:", "zed:", "raycast:", "mcp:", "chatgpt:", "goose:",
]);

function isValidRedirectUri(uri) {
  if (typeof uri !== "string" || uri.includes("*") || /[\r\n\s]/.test(uri)) return { ok: false, reason: "wildcard" };
  let u;
  try {
    u = new URL(uri);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (u.username || u.password) return { ok: false, reason: "userinfo" };
  if (u.protocol === "https:") return { ok: true };
  // RFC 8252 §7.3 loopback redirect (with or without path/port)
  if (u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]")) {
    return { ok: true };
  }
  // RFC 8252 §7.1 allowlist: reverse-DNS private schemes (contain a dot, e.g. com.example.app:) or known desktop AI/editor schemes
  const isReverseDnsScheme = /^[a-z][a-z0-9-]*\.[a-z0-9.-]+:$/.test(u.protocol);
  if (isReverseDnsScheme || ALLOWED_NATIVE_SCHEMES.has(u.protocol)) {
    return { ok: true };
  }
  return { ok: false, reason: "insecure" };
}

const VALID_MODES = new Set(["auto", "rfc9728", "rfc8414", "www-authenticate", "cimd"]);

export function validateMcpOAuth(rawText, mode = "auto") {
  if (typeof mode !== "string" || !VALID_MODES.has(mode)) {
    return {
      ok: false,
      code: "INVALID_MODE",
      message: `Unsupported mode ${JSON.stringify(mode)}. Expected one of: auto, rfc9728, rfc8414, www-authenticate, cimd.`,
    };
  }
  const text = String(rawText || "").trim();
  if (!text) return { ok: false, code: "EMPTY_INPUT", message: "Paste RFC 9728 JSON, RFC 8414/OIDC JSON, CIMD client metadata JSON, or a WWW-Authenticate header." };

  const hostile = scanHostileText(text);
  const errors = [];
  const warnings = [];
  const info = [];

  for (const h of hostile) {
    (h.severity === "error" ? errors : warnings).push({ code: h.code, path: "$", message: h.message });
  }

  // Support pasting a full HTTP 401/403 response block (extract WWW-Authenticate header lines)
  let authSource = text;
  if (/^HTTP\/\d(?:\.\d)?\s+\d{3}\b/i.test(text)) {
    const headerBlock = text.split(/\r?\n\r?\n/)[0];
    const wwwLines = headerBlock.split(/\r?\n/).filter((l) => /^www-authenticate\s*:/i.test(l.trim()));
    if (wwwLines.length > 0) {
      authSource = wwwLines.join("\n");
    }
  }

  const looksLikeAuthHeader = /^www-authenticate\s*:/i.test(authSource) || /^(?:bearer|basic)\b/i.test(authSource);
  if (mode === "www-authenticate" || (mode === "auto" && looksLikeAuthHeader)) {
    const bearers = parseBearerChallenges(authSource);
    if (bearers.length === 0) {
      errors.push({ code: "MISSING_BEARER_SCHEME", path: "WWW-Authenticate", message: "MCP OAuth 2.1 challenges must include a `Bearer` auth scheme challenge." });
      return { ok: false, detectedType: "www-authenticate", errors, warnings, info };
    }
    // Use the Bearer challenge containing resource_metadata or insufficient_scope, else first Bearer
    const params = bearers.find((p) => p.has("resource_metadata") || p.get("error") === "insufficient_scope") || bearers[0];
    const errVal = params.get("error") || "";
    const rmVal = params.get("resource_metadata") || "";
    const scopeVal = params.get("scope") || "";
    const isStepUp = errVal === "insufficient_scope";

    if (isStepUp) {
      info.push('Detected MCP 2026-07-28 HTTP 403 step-up authorization challenge (`error="insufficient_scope"`).');
      if (!scopeVal) {
        errors.push({
          code: "STEP_UP_MISSING_SCOPE",
          path: "WWW-Authenticate.scope",
          message: 'HTTP 403 `error="insufficient_scope"` step-up challenges MUST include `scope="..."` naming the additional scope(s) required.',
        });
      }
      if (rmVal) {
        if (!isValidHttpsUrl(rmVal)) {
          errors.push({ code: "INVALID_RESOURCE_METADATA_URL", path: "WWW-Authenticate.resource_metadata", message: "`resource_metadata` must be a valid HTTPS URL." });
        } else {
          checkUrlHygiene(rmVal, "WWW-Authenticate.resource_metadata", errors);
        }
      }
    } else {
      if (!rmVal) {
        warnings.push({
          code: "MISSING_RESOURCE_METADATA_PARAM",
          path: "WWW-Authenticate",
          message: 'Recommended (RFC 9728 / MCP OAuth): include `resource_metadata="https://<host>/.well-known/oauth-protected-resource[/path]"` in 401 challenges so clients skip fallback probing.',
        });
      } else if (!isValidHttpsUrl(rmVal)) {
        errors.push({ code: "INVALID_RESOURCE_METADATA_URL", path: "WWW-Authenticate.resource_metadata", message: "`resource_metadata` must be a valid HTTPS URL." });
      } else {
        checkUrlHygiene(rmVal, "WWW-Authenticate.resource_metadata", errors);
        info.push(`resource_metadata points to ${rmVal}`);
      }
      if (!scopeVal) {
        warnings.push({
          code: "NO_SCOPE_HINT",
          path: "WWW-Authenticate",
          message: 'Consider adding `scope="..."` so MCP clients request least-privilege scopes on first connect.',
        });
      }
    }
    return { ok: errors.length === 0, detectedType: isStepUp ? "www-authenticate-step-up" : "www-authenticate", errors, warnings, info };
  }

  const parsed = safeJsonParse(text);
  if (!parsed.ok) {
    return { ok: false, detectedType: "invalid", errors: [{ code: parsed.code, path: "$", message: parsed.message }], warnings, info };
  }

  const doc = parsed.value;
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return {
      ok: false,
      detectedType: "invalid",
      errors: [{ code: "ROOT_NOT_OBJECT", path: "$", message: "Metadata document must be a JSON object." }],
      warnings,
      info,
    };
  }

  let detected = mode;
  if (detected === "auto") {
    if (Object.hasOwn(doc, "resource") || Object.hasOwn(doc, "authorization_servers")) detected = "rfc9728";
    else if (Object.hasOwn(doc, "client_id") || Object.hasOwn(doc, "redirect_uris")) detected = "cimd";
    else if (Object.hasOwn(doc, "issuer") || Object.hasOwn(doc, "authorization_endpoint") || Object.hasOwn(doc, "token_endpoint")) detected = "rfc8414";
    else detected = "rfc9728";
  }

  if (detected === "rfc9728") {
    if (typeof doc.resource !== "string" || !isValidHttpsUrl(doc.resource)) {
      errors.push({
        code: "RFC9728_MISSING_OR_INVALID_RESOURCE",
        path: "/resource",
        message: "RFC 9728 requires `resource` to be the exact canonical HTTPS URL of your MCP endpoint (RFC 8707 resource indicator).",
      });
    } else {
      checkUrlHygiene(doc.resource, "/resource", errors);
      if (doc.resource.includes("#")) {
        errors.push({ code: "RFC9728_FRAGMENT_IN_RESOURCE", path: "/resource", message: "`resource` URL must not contain a `#fragment`." });
      }
      const u = new URL(doc.resource);
      if (u.pathname.length > 1 && u.pathname.endsWith("/")) {
        warnings.push({
          code: "TRAILING_SLASH_MISMATCH_RISK",
          path: "/resource",
          message: "`resource` ends with a trailing slash; strict MCP clients byte-compare `resource` against the endpoint URL and abort silently on mismatch.",
        });
      }
      const expected = expectedRfc9728Path(doc.resource);
      info.push(`Path-scoped RFC 9728 discovery location for this resource: ${expected} (plus root /.well-known/oauth-protected-resource fallback).`);
    }

    if (!Array.isArray(doc.authorization_servers) || doc.authorization_servers.length === 0) {
      errors.push({
        code: "RFC9728_MISSING_AUTH_SERVERS",
        path: "/authorization_servers",
        message: "`authorization_servers` must be a non-empty array of HTTPS issuer URLs.",
      });
    } else {
      doc.authorization_servers.forEach((u, idx) => {
        if (!isValidHttpsUrl(u)) {
          errors.push({ code: "INVALID_AUTH_SERVER_URL", path: `/authorization_servers/${idx}`, message: "Authorization server issuer must be an HTTPS URL." });
        } else {
          checkUrlHygiene(u, `/authorization_servers/${idx}`, errors);
        }
      });
    }

    if (Array.isArray(doc.bearer_methods_supported)) {
      if (doc.bearer_methods_supported.includes("query")) {
        errors.push({
          code: "UNSAFE_BEARER_QUERY_PARAM",
          path: "/bearer_methods_supported",
          message: 'OAuth 2.1 forbids passing bearer tokens in URL query parameters (`"query"`). Use `["header"]` only.',
        });
      }
      if (!doc.bearer_methods_supported.includes("header")) {
        warnings.push({ code: "MISSING_HEADER_BEARER_METHOD", path: "/bearer_methods_supported", message: 'Include `"header"` in `bearer_methods_supported`.' });
      }
    } else {
      warnings.push({ code: "MISSING_BEARER_METHODS", path: "/bearer_methods_supported", message: 'Recommended: set `"bearer_methods_supported": ["header"]` explicitly.' });
    }

    if (!Array.isArray(doc.scopes_supported) || doc.scopes_supported.length === 0) {
      warnings.push({ code: "MISSING_SCOPES_SUPPORTED", path: "/scopes_supported", message: "List `scopes_supported` so MCP clients request least-privilege scopes (and step up via 403 insufficient_scope)." });
    }
  } else if (detected === "rfc8414") {
    for (const field of ["issuer", "authorization_endpoint", "token_endpoint"]) {
      if (!isValidHttpsUrl(doc[field])) {
        errors.push({ code: `RFC8414_INVALID_${field.toUpperCase()}`, path: `/${field}`, message: `\`${field}\` must be a valid HTTPS URL.` });
      } else {
        checkUrlHygiene(doc[field], `/${field}`, errors);
        if (field === "issuer") {
          const iu = new URL(doc[field]);
          if (iu.search || iu.hash) {
            errors.push({
              code: "RFC8414_ISSUER_QUERY_OR_FRAGMENT",
              path: "/issuer",
              message: "RFC 8414 §2 forbids query (`?`) or fragment (`#`) components in `issuer`.",
            });
          }
        }
      }
    }
    const pkce = Array.isArray(doc.code_challenge_methods_supported) ? doc.code_challenge_methods_supported : [];
    if (!pkce.includes("S256")) {
      errors.push({
        code: "MCP_OAUTH21_MISSING_PKCE_S256",
        path: "/code_challenge_methods_supported",
        message: 'MCP OAuth 2.1 mandates PKCE with `"S256"` in `code_challenge_methods_supported`.',
      });
    }
    if (pkce.includes("plain")) {
      warnings.push({ code: "LEGACY_PKCE_PLAIN", path: "/code_challenge_methods_supported", message: 'Remove `"plain"` PKCE method under OAuth 2.1.' });
    }
    if (!Array.isArray(doc.response_types_supported) || !doc.response_types_supported.includes("code")) {
      errors.push({ code: "MISSING_CODE_RESPONSE_TYPE", path: "/response_types_supported", message: 'RFC 8414 / OAuth 2.1 requires `response_types_supported` to include `"code"`.' });
    }
    if (Array.isArray(doc.grant_types_supported) && !doc.grant_types_supported.includes("authorization_code")) {
      warnings.push({ code: "MISSING_AUTH_CODE_GRANT", path: "/grant_types_supported", message: 'Interactive MCP user flows require `"authorization_code"` in `grant_types_supported`.' });
    }
    if (!doc.client_id_metadata_document_supported && !doc.registration_endpoint) {
      warnings.push({
        code: "NO_CLIENT_ONBOARDING_MECHANISM",
        path: "$",
        message: "Neither `client_id_metadata_document_supported: true` (SEP-991 CIMD) nor `registration_endpoint` (RFC 7591 DCR) is advertised; unknown MCP clients cannot onboard.",
      });
    }
    if (doc.registration_endpoint && !doc.client_id_metadata_document_supported) {
      warnings.push({
        code: "DCR_SPOOFING_SURFACE",
        path: "/registration_endpoint",
        message: "Open DCR (`/register`) accepts unauthenticated writes and lets any caller spoof client names. Prefer SEP-991 `client_id_metadata_document_supported: true` (CIMD).",
      });
    }
    info.push("MCP clients check RFC 8414 `/.well-known/oauth-authorization-server` and fall back to OIDC `/.well-known/openid-configuration`.");
  } else if (detected === "cimd") {
    if (!isValidHttpsUrl(doc.client_id)) {
      errors.push({
        code: "CIMD_INVALID_CLIENT_ID",
        path: "/client_id",
        message: "SEP-991 CIMD requires `client_id` to be the exact HTTPS URL where this JSON document is hosted (with a non-root path).",
      });
    } else {
      checkUrlHygiene(doc.client_id, "/client_id", errors);
      const u = new URL(doc.client_id);
      if (u.pathname === "/" || u.pathname === "") {
        errors.push({
          code: "CIMD_ROOT_PATH_FORBIDDEN",
          path: "/client_id",
          message: "CIMD `client_id` URL MUST include a path component (not bare `/`), e.g. `https://app.example/oauth/client.json`.",
        });
      }
      if (u.search || u.hash) {
        errors.push({ code: "CIMD_QUERY_OR_FRAGMENT", path: "/client_id", message: "CIMD `client_id` URL must not include query strings or fragments." });
      }
    }
    if (Object.hasOwn(doc, "client_secret")) {
      errors.push({
        code: "CIMD_CLIENT_SECRET_PROPERTY_FORBIDDEN",
        path: "/client_secret",
        message: "CIMD documents are publicly fetched over HTTPS — never include a `client_secret` property.",
      });
    }
    if (typeof doc.client_name !== "string" || !doc.client_name.trim()) {
      errors.push({ code: "CIMD_MISSING_CLIENT_NAME", path: "/client_name", message: "`client_name` is required for user consent screens." });
    }
    if (!Array.isArray(doc.redirect_uris) || doc.redirect_uris.length === 0) {
      errors.push({ code: "CIMD_MISSING_REDIRECT_URIS", path: "/redirect_uris", message: "`redirect_uris` must be a non-empty array of exact callback URIs." });
    } else {
      doc.redirect_uris.forEach((uri, idx) => {
        const chk = isValidRedirectUri(uri);
        if (!chk.ok) {
          if (chk.reason === "wildcard") {
            errors.push({ code: "CIMD_WILDCARD_REDIRECT", path: `/redirect_uris/${idx}`, message: "Wildcard or whitespace redirect URIs are forbidden (open-redirect risk)." });
          } else if (chk.reason === "userinfo") {
            errors.push({ code: "URL_USERINFO_FORBIDDEN", path: `/redirect_uris/${idx}`, message: "Redirect URI must not contain userinfo (`user:pass@`)." });
          } else {
            errors.push({
              code: "CIMD_INSECURE_REDIRECT",
              path: `/redirect_uris/${idx}`,
              message: "Redirect URI must use https://, RFC 8252 loopback http://127.0.0.1|localhost, reverse-DNS custom scheme, or allowlisted native scheme (claude://, cursor://, vscode://).",
            });
          }
        } else {
          checkUrlHygiene(uri, `/redirect_uris/${idx}`, errors);
        }
      });
    }
    const authMethod = doc.token_endpoint_auth_method || "none";
    if (["client_secret_basic", "client_secret_post", "client_secret_jwt"].includes(authMethod)) {
      errors.push({
        code: "CIMD_SHARED_SECRET_FORBIDDEN",
        path: "/token_endpoint_auth_method",
        message: `CIMD documents are public — shared-secret auth method "${authMethod}" is forbidden. Use "none" (public + PKCE) or "private_key_jwt" with jwks_uri.`,
      });
    }
    if (authMethod === "private_key_jwt" && !doc.jwks_uri && !doc.jwks) {
      errors.push({ code: "CIMD_MISSING_JWKS", path: "/jwks_uri", message: "`private_key_jwt` requires `jwks_uri` or `jwks`." });
    }
    if (authMethod === "tls_client_auth" || authMethod === "self_signed_tls_client_auth") {
      warnings.push({
        code: "CIMD_MTLS_INTEROP_WARNING",
        path: "/token_endpoint_auth_method",
        message: `"${authMethod}" requires mTLS certificate binding (RFC 8705) on the authorization server and matching subject/jwks metadata — many MCP OAuth servers only accept "none" (PKCE) or "private_key_jwt".`,
      });
    }
  }

  return { ok: errors.length === 0, detectedType: detected, errors, warnings, info };
}

export function generateRfc9728Template({ domain = "mcp.example.com", mcpPath = "/mcp", issuer = "https://auth.example.com" } = {}) {
  const cleanDom = normalizeDomain(String(domain || "").split(/[\r\n]/)[0]) || "mcp.example.com";
  // Strip query, fragment, whitespace, quotes, and dot-segments so output always passes RFC 9728 validation
  const rawPath = String(mcpPath || "/mcp")
    .split(/[\r\n?#]/)[0]
    .trim()
    .replace(/["\s\\]/g, "")
    .replace(/%2e/gi, ".");
  const safeSegments = rawPath.split("/").filter((seg) => seg && seg !== "." && seg !== "..");
  const cleanPath = safeSegments.length > 0 ? "/" + safeSegments.join("/") : "/";
  const rawIssuer = String(issuer || "").split(/[\r\n]/)[0].trim();
  const cleanIssuer = isValidHttpsUrl(rawIssuer) ? rawIssuer : "https://auth.example.com";

  const resource = `https://${cleanDom}${cleanPath === "/" ? "" : cleanPath}`;
  const prmUrl = expectedRfc9728Path(resource);
  return {
    resourceMetadataPath: new URL(prmUrl).pathname,
    resourceMetadataJson: JSON.stringify({
      resource,
      authorization_servers: [cleanIssuer],
      scopes_supported: ["mcp:read", "mcp:tools"],
      bearer_methods_supported: ["header"],
      resource_documentation: `https://${cleanDom}/docs`,
    }, null, 2),
    wwwAuthenticateHeader: `WWW-Authenticate: Bearer resource_metadata="${prmUrl}", scope="mcp:read"`,
    stepUpHeader: `WWW-Authenticate: Bearer error="insufficient_scope", scope="mcp:read mcp:tools", resource_metadata="${prmUrl}"`,
  };
}

export const SAMPLE_BROKEN_MCP_OAUTH = JSON.stringify({
  resource: "http://mcp.example.com/mcp#v1",
  authorization_servers: [],
  bearer_methods_supported: ["query"],
}, null, 2);

export const SAMPLE_CLEAN_MCP_OAUTH = JSON.stringify({
  resource: "https://mcp.example.com/mcp",
  authorization_servers: ["https://auth.example.com"],
  scopes_supported: ["mcp:read", "mcp:tools"],
  bearer_methods_supported: ["header"],
  resource_documentation: "https://mcp.example.com/docs",
}, null, 2);
