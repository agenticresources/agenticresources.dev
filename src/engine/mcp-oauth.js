/**
 * MCP OAuth 2.1 / July 2026 MCP Authorization Revision (2026-07-28)
 * RFC 9728 Protected Resource Metadata (incl. path-scoped URLs & exact URI matching),
 * RFC 8414 / OIDC Discovery, 401/403 WWW-Authenticate (incl. insufficient_scope step-up),
 * and OAuth CIMD (SEP-991) Pre-Flight Debugger & Config Generator.
 */

import { isValidHttpsUrl, safeJsonParse, scanHostileText } from "./security.js";

function parseAuthParams(challengeStr) {
  const params = new Map();
  // Matches both quoted key="value" and unquoted key=token per RFC 9110 §11.2
  const re = /([a-zA-Z0-9_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,]+))/g;
  let m;
  while ((m = re.exec(challengeStr)) !== null) {
    params.set(m[1].toLowerCase(), m[2] !== undefined ? m[2] : m[3]);
  }
  return params;
}

export function expectedRfc9728Path(resourceUrl) {
  try {
    const u = new URL(resourceUrl);
    const p = u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "");
    return `${u.origin}/.well-known/oauth-protected-resource${p}`;
  } catch {
    return "";
  }
}

export function validateMcpOAuth(rawText, mode = "auto") {
  const text = String(rawText || "").trim();
  if (!text) return { ok: false, code: "EMPTY_INPUT", message: "Paste RFC 9728 JSON, RFC 8414/OIDC JSON, CIMD client metadata JSON, or a WWW-Authenticate header." };

  const hostile = scanHostileText(text);
  const errors = [];
  const warnings = [];
  const info = [];

  for (const h of hostile) {
    (h.severity === "error" ? errors : warnings).push({ code: h.code, path: "$", message: h.message });
  }

  // Detect WWW-Authenticate header mode (401 initial challenge OR 403 insufficient_scope step-up)
  if (mode === "www-authenticate" || (mode === "auto" && (/^www-authenticate\s*:/i.test(text) || /^bearer\b/i.test(text)))) {
    const headerVal = text.replace(/^www-authenticate\s*:\s*/i, "").trim();
    if (!/^bearer\b/i.test(headerVal)) {
      errors.push({ code: "MISSING_BEARER_SCHEME", path: "WWW-Authenticate", message: "MCP OAuth 2.1 challenges must use the `Bearer` auth scheme." });
    }
    const params = parseAuthParams(headerVal);
    const errVal = params.get("error") || "";
    const rmVal = params.get("resource_metadata") || "";
    const scopeVal = params.get("scope") || "";
    const isStepUp = errVal === "insufficient_scope";

    if (isStepUp) {
      info.push("Detected MCP 2026-07-28 HTTP 403 step-up authorization challenge (`error=\"insufficient_scope\"`).");
      if (!scopeVal) {
        errors.push({
          code: "STEP_UP_MISSING_SCOPE",
          path: "WWW-Authenticate.scope",
          message: 'HTTP 403 `error="insufficient_scope"` step-up challenges MUST include `scope="..."` naming the additional scope(s) required.',
        });
      }
      if (rmVal && !isValidHttpsUrl(rmVal)) {
        errors.push({ code: "INVALID_RESOURCE_METADATA_URL", path: "WWW-Authenticate.resource_metadata", message: "`resource_metadata` must be a valid HTTPS URL." });
      }
    } else {
      if (!rmVal) {
        errors.push({
          code: "MISSING_RESOURCE_METADATA_PARAM",
          path: "WWW-Authenticate",
          message: 'RFC 9728 / MCP OAuth requires `resource_metadata="https://<host>/.well-known/oauth-protected-resource[/path]"` in 401 challenges.',
        });
      } else if (!isValidHttpsUrl(rmVal)) {
        errors.push({
          code: "INVALID_RESOURCE_METADATA_URL",
          path: "WWW-Authenticate.resource_metadata",
          message: "`resource_metadata` must be a valid HTTPS URL (not http:// or relative path).",
        });
      } else {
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
    if ("resource" in doc || "authorization_servers" in doc) detected = "rfc9728";
    else if ("client_id" in doc || "redirect_uris" in doc) detected = "cimd";
    else if ("issuer" in doc || "authorization_endpoint" in doc || "token_endpoint" in doc) detected = "rfc8414";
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
      info.push(`Path-scoped RFC 9728 discovery location for this resource: ${expected} (also consider root /.well-known/oauth-protected-resource fallback).`);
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
    if (Array.isArray(doc.response_types_supported) && !doc.response_types_supported.includes("code")) {
      errors.push({ code: "MISSING_CODE_RESPONSE_TYPE", path: "/response_types_supported", message: 'OAuth 2.1 requires `"code"` in `response_types_supported`.' });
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
    info.push("MCP clients check RFC 8414 `/.well-known/oauth-authorization-server` and fall back to OIDC `/.well-known/openid-configuration` (with path insertion for path-scoped issuers).");
  } else if (detected === "cimd") {
    if (!isValidHttpsUrl(doc.client_id)) {
      errors.push({
        code: "CIMD_INVALID_CLIENT_ID",
        path: "/client_id",
        message: "SEP-991 CIMD requires `client_id` to be the exact HTTPS URL where this JSON document is hosted (with a non-root path).",
      });
    } else {
      const u = new URL(doc.client_id);
      if (u.pathname === "/" || u.pathname === "") {
        errors.push({
          code: "CIMD_ROOT_PATH_FORBIDDEN",
          path: "/client_id",
          message: "CIMD `client_id` URL MUST include a path component (not bare `/`), e.g. `https://app.example/oauth/client.json`.",
        });
      }
      if (u.search || u.hash) {
        errors.push({ code: "CIMD_QUERY_OR_FRAGMENT", path: "/client_id", message: "CIMD `client_id` URL should not include query strings or fragments." });
      }
    }
    if (typeof doc.client_name !== "string" || !doc.client_name.trim()) {
      errors.push({ code: "CIMD_MISSING_CLIENT_NAME", path: "/client_name", message: "`client_name` is required for user consent screens." });
    }
    if (!Array.isArray(doc.redirect_uris) || doc.redirect_uris.length === 0) {
      errors.push({ code: "CIMD_MISSING_REDIRECT_URIS", path: "/redirect_uris", message: "`redirect_uris` must be a non-empty array of exact callback URIs." });
    } else {
      doc.redirect_uris.forEach((uri, idx) => {
        if (typeof uri !== "string" || uri.includes("*")) {
          errors.push({ code: "CIMD_WILDCARD_REDIRECT", path: `/redirect_uris/${idx}`, message: "Wildcard redirect URIs are forbidden (open-redirect risk)." });
        } else if (!/^https:\/\//.test(uri) && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//.test(uri)) {
          errors.push({ code: "CIMD_INSECURE_REDIRECT", path: `/redirect_uris/${idx}`, message: "Redirect URI must use https:// (or loopback http://127.0.0.1 / http://localhost for native clients)." });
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
  }

  return { ok: errors.length === 0, detectedType: detected, errors, warnings, info };
}

export function generateRfc9728Template({ domain = "mcp.example.com", mcpPath = "/mcp", issuer = "https://auth.example.com" } = {}) {
  const cleanPath = mcpPath.startsWith("/") ? mcpPath.replace(/\/+$/, "") || "/" : "/" + mcpPath.replace(/\/+$/, "");
  const resource = `https://${domain}${cleanPath === "/" ? "" : cleanPath}`;
  const prmUrl = expectedRfc9728Path(resource);
  return {
    resourceMetadataPath: new URL(prmUrl).pathname,
    resourceMetadataJson: JSON.stringify({
      resource,
      authorization_servers: [issuer],
      scopes_supported: ["mcp:read", "mcp:tools"],
      bearer_methods_supported: ["header"],
      resource_documentation: `https://${domain}/docs`,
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
