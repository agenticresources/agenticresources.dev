/**
 * MCP OAuth 2.1 / RFC 9728 Protected Resource Metadata / RFC 8414 Auth Server /
 * OAuth CIMD (SEP-991) Pre-Flight Debugger & Config Generator.
 */

import { isValidHttpsUrl, safeJsonParse, scanHostileText } from "./security.js";

export function validateMcpOAuth(rawText, mode = "auto") {
  const text = String(rawText || "").trim();
  if (!text) return { ok: false, code: "EMPTY_INPUT", message: "Paste RFC 9728 JSON, RFC 8414 JSON, CIMD client metadata JSON, or a WWW-Authenticate header." };

  const hostile = scanHostileText(text);
  const errors = [];
  const warnings = [];
  const info = [];

  for (const h of hostile) {
    (h.severity === "error" ? errors : warnings).push({ code: h.code, path: "$", message: h.message });
  }

  // Detect WWW-Authenticate header mode
  if (mode === "www-authenticate" || (mode === "auto" && /^www-authenticate\s*:/i.test(text)) || (mode === "auto" && /^bearer\s+/i.test(text))) {
    const headerVal = text.replace(/^www-authenticate\s*:\s*/i, "").trim();
    if (!/^bearer\b/i.test(headerVal)) {
      errors.push({ code: "MISSING_BEARER_SCHEME", path: "WWW-Authenticate", message: "MCP OAuth 2.1 401 challenges must use the `Bearer` auth scheme." });
    }
    const rmMatch = headerVal.match(/resource_metadata\s*=\s*"([^"]+)"/i);
    if (!rmMatch) {
      errors.push({
        code: "MISSING_RESOURCE_METADATA_PARAM",
        path: "WWW-Authenticate",
        message: 'RFC 9728 / MCP OAuth requires `resource_metadata="https://<host>/.well-known/oauth-protected-resource"` in the 401 WWW-Authenticate header.',
      });
    } else if (!isValidHttpsUrl(rmMatch[1])) {
      errors.push({
        code: "INVALID_RESOURCE_METADATA_URL",
        path: "WWW-Authenticate.resource_metadata",
        message: "resource_metadata must be a valid HTTPS URL (not http:// or a relative path).",
      });
    } else {
      info.push(`resource_metadata points to ${rmMatch[1]}`);
    }
    if (!/scope\s*=\s*"[^"]+"/i.test(headerVal)) {
      warnings.push({
        code: "NO_SCOPE_HINT",
        path: "WWW-Authenticate",
        message: 'Consider adding `scope="mcp:read"` so MCP clients know minimum required scopes before calling the authorization server.',
      });
    }
    return { ok: errors.length === 0, detectedType: "www-authenticate", errors, warnings, info };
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

  // Auto-detect document type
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
    } else if (doc.resource.includes("#")) {
      errors.push({ code: "RFC9728_FRAGMENT_IN_RESOURCE", path: "/resource", message: "`resource` URL must not contain a `#fragment`." });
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
      warnings.push({ code: "MISSING_SCOPES_SUPPORTED", path: "/scopes_supported", message: "List `scopes_supported` so MCP clients request least-privilege scopes." });
    }
    info.push("Host this document at `/.well-known/oauth-protected-resource` (and path-scoped `/.well-known/oauth-protected-resource/mcp` if your MCP server is not at root).");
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
          message: "CIMD `client_id` URL MUST include a path component (not the bare origin `/`), e.g. `https://app.example/oauth/client.json`.",
        });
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
  const cleanPath = mcpPath.startsWith("/") ? mcpPath : "/" + mcpPath;
  const resource = `https://${domain}${cleanPath}`;
  return {
    resourceMetadataJson: JSON.stringify({
      resource,
      authorization_servers: [issuer],
      scopes_supported: ["mcp:read", "mcp:tools"],
      bearer_methods_supported: ["header"],
      resource_documentation: `https://${domain}/docs`,
    }, null, 2),
    wwwAuthenticateHeader: `WWW-Authenticate: Bearer resource_metadata="https://${domain}/.well-known/oauth-protected-resource", scope="mcp:read"`,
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
