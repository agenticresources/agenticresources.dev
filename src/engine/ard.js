/**
 * ARD v0.91 + IETF DAWN (application/ard+json) Strict Conformance Validator
 * and Legacy ai-catalog.json -> ard.json 1-Click Migrator.
 */

import { isValidHttpsUrl, safeJsonParse, scanHostileText } from "./security.js";

const URN_AIR_RE = /^urn:air:[a-z0-9.-]+(?::[a-z0-9._-]+){1,4}$/i;
const DEPRECATED_TYPES = new Map([
  ["application/mcp-server+json", "application/mcp-server-card+json"],
  ["application/a2a+json", "application/json"],
]);

export function validateArdManifest(rawText) {
  const parsed = safeJsonParse(rawText);
  if (!parsed.ok) {
    return {
      ok: false,
      lighthouseScore: 0,
      errors: [{ code: parsed.code, path: "$", message: parsed.message }],
      warnings: [],
      entryCount: 0,
    };
  }

  const doc = parsed.value;
  const errors = [];
  const warnings = [];

  for (const h of scanHostileText(rawText)) {
    (h.severity === "error" ? errors : warnings).push({ code: h.code, path: "$", message: h.message });
  }

  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return {
      ok: false,
      lighthouseScore: 0,
      errors: [{ code: "ROOT_NOT_OBJECT", path: "$", message: "ARD v0.91 manifest root must be a JSON object containing an `entries` array." }],
      warnings,
      entryCount: 0,
    };
  }

  if ("collections" in doc) {
    warnings.push({ code: "DEPRECATED_COLLECTIONS", path: "/collections", message: "Top-level `collections` is deprecated in ARD v0.91 — flatten items into `entries`." });
  }

  if (doc.host && typeof doc.host === "object") {
    if ("name" in doc.host && !("displayName" in doc.host)) {
      errors.push({ code: "LEGACY_HOST_NAME", path: "/host/name", message: "Legacy AI Catalog v0.2 field `host.name` found — rename to `host.displayName`." });
    }
  }

  if (!Array.isArray(doc.entries)) {
    errors.push({ code: "MISSING_ENTRIES_ARRAY", path: "/entries", message: "Manifest must contain a top-level `entries` array." });
    return { ok: false, lighthouseScore: 0, errors, warnings, entryCount: 0 };
  }

  if (doc.entries.length === 0) {
    warnings.push({ code: "EMPTY_ENTRIES", path: "/entries", message: "`entries` array is empty — publish actual callable resources rather than an empty shell." });
  }

  const seenIds = new Set();
  doc.entries.forEach((entry, idx) => {
    const base = `/entries/${idx}`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push({ code: "ENTRY_NOT_OBJECT", path: base, message: "Entry must be a JSON object." });
      return;
    }

    // Legacy v0.2 id -> identifier trap
    if ("id" in entry && !("identifier" in entry)) {
      errors.push({ code: "LEGACY_ENTRY_ID", path: `${base}/id`, message: "Legacy `id` field found — ARD v0.91 requires `identifier` (`urn:air:<publisher>:<name>`)." });
    } else if (typeof entry.identifier !== "string" || !entry.identifier.trim()) {
      errors.push({ code: "MISSING_IDENTIFIER", path: `${base}/identifier`, message: "Required field `identifier` is missing." });
    } else {
      if (entry.identifier.startsWith("urn:ai:")) {
        errors.push({ code: "LEGACY_URN_AI_PREFIX", path: `${base}/identifier`, message: "Legacy `urn:ai:` prefix found — ARD v0.91 requires `urn:air:<publisher>:[namespace:]<name>`." });
      } else if (!URN_AIR_RE.test(entry.identifier)) {
        errors.push({ code: "INVALID_URN_AIR", path: `${base}/identifier`, message: "Invalid domain-anchored URN; expected `urn:air:<publisher>:[namespace:]<name>`." });
      }
      if (seenIds.has(entry.identifier)) {
        errors.push({ code: "DUPLICATE_IDENTIFIER", path: `${base}/identifier`, message: "Duplicate `identifier` in manifest." });
      }
      seenIds.add(entry.identifier);
    }

    if (typeof entry.displayName !== "string" || !entry.displayName.trim()) {
      errors.push({ code: "MISSING_DISPLAY_NAME", path: `${base}/displayName`, message: "Required field `displayName` is missing." });
    }

    if (typeof entry.type !== "string" || !entry.type.trim()) {
      errors.push({ code: "MISSING_TYPE", path: `${base}/type`, message: "Required field `type` (IANA media type) is missing." });
    } else if (DEPRECATED_TYPES.has(entry.type)) {
      warnings.push({
        code: "DEPRECATED_MEDIA_TYPE",
        path: `${base}/type`,
        message: `Deprecated media type "${entry.type}" — use "${DEPRECATED_TYPES.get(entry.type)}" (Lighthouse 0.9 warning).`,
      });
    }

    // Mutually exclusive value-or-reference rule (url XOR data)
    const hasUrl = typeof entry.url === "string" && entry.url.trim().length > 0;
    const hasData = "data" in entry && entry.data !== undefined && entry.data !== null;
    if (hasUrl && hasData) {
      errors.push({ code: "BOTH_URL_AND_DATA", path: base, message: "ARD v0.91 forbids specifying both `url` and inline `data` on the same entry." });
    } else if (!hasUrl && !hasData) {
      errors.push({ code: "MISSING_URL_OR_DATA", path: base, message: "Entry must specify exactly one of `url` (HTTPS reference) or inline `data`." });
    } else if (hasUrl && !isValidHttpsUrl(entry.url)) {
      errors.push({ code: "INVALID_ENTRY_URL", path: `${base}/url`, message: "`url` must be a valid https:// URL." });
    }

    // trustManifest check
    if ("trustManifest" in entry && entry.trustManifest !== undefined) {
      if (!entry.trustManifest || typeof entry.trustManifest !== "object" || typeof entry.trustManifest.identity !== "string" || !entry.trustManifest.identity.trim()) {
        errors.push({ code: "INVALID_TRUST_MANIFEST", path: `${base}/trustManifest`, message: "`trustManifest`, when present, must be an object with a non-empty string `identity`." });
      }
    }

    // Best-practice representativeQueries (2-5 strings -> Lighthouse 0.9 warning if missing/out of range)
    if (!Array.isArray(entry.representativeQueries) || entry.representativeQueries.length < 2 || entry.representativeQueries.length > 5) {
      warnings.push({
        code: "REPRESENTATIVE_QUERIES_RANGE",
        path: `${base}/representativeQueries`,
        message: "Provide 2-5 natural-language `representativeQueries` (Lighthouse awards 0.9 partial warning when absent or out of range).",
      });
    }
  });

  const lighthouseScore = errors.length > 0 ? 0 : (warnings.length > 0 ? 0.9 : 1);
  return {
    ok: errors.length === 0,
    lighthouseScore,
    errors,
    warnings,
    entryCount: doc.entries.length,
  };
}

export function migrateAiCatalogToArd(rawText, fallbackDomain = "example.com") {
  const parsed = safeJsonParse(rawText);
  if (!parsed.ok) return { ok: false, code: parsed.code, message: parsed.message };
  const src = parsed.value;
  if (!src || typeof src !== "object") return { ok: false, code: "ROOT_NOT_OBJECT", message: "Input must be a JSON object or array." };

  const changes = [];
  const rawEntries = Array.isArray(src)
    ? src
    : (Array.isArray(src.entries) ? src.entries : (Array.isArray(src.collections) ? src.collections : []));

  const out = {
    specVersion: "0.91",
  };
  if (src.host && typeof src.host === "object") {
    out.host = {
      displayName: src.host.displayName || src.host.name || fallbackDomain,
      identifier: src.host.identifier || `did:web:${fallbackDomain}`,
      ...(src.host.documentationUrl ? { documentationUrl: src.host.documentationUrl } : {}),
    };
    if ("name" in src.host && !("displayName" in src.host)) changes.push("Renamed host.name -> host.displayName");
  }

  out.entries = rawEntries.map((e, idx) => {
    const item = { ...e };
    if (!item["@context"]) {
      item["@context"] = "https://agenticresourcediscovery.org/context/v1";
      changes.push(`Entry[${idx}]: added @context`);
    }
    if ("id" in item && !("identifier" in item)) {
      item.identifier = item.id;
      delete item.id;
      changes.push(`Entry[${idx}]: renamed id -> identifier`);
    }
    if (typeof item.identifier === "string" && item.identifier.startsWith("urn:ai:")) {
      item.identifier = item.identifier.replace(/^urn:ai:/, "urn:air:");
      changes.push(`Entry[${idx}]: upgraded urn:ai: -> urn:air:`);
    } else if (typeof item.identifier !== "string" || !URN_AIR_RE.test(item.identifier)) {
      const slug = String(item.displayName || item.name || `resource-${idx + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      item.identifier = `urn:air:${fallbackDomain}:resource:${slug || idx + 1}`;
      changes.push(`Entry[${idx}]: normalized identifier to ${item.identifier}`);
    }
    if (!item.displayName && item.name) {
      item.displayName = item.name;
      delete item.name;
      changes.push(`Entry[${idx}]: renamed name -> displayName`);
    }
    if (DEPRECATED_TYPES.has(item.type)) {
      const nextType = DEPRECATED_TYPES.get(item.type);
      changes.push(`Entry[${idx}]: upgraded type ${item.type} -> ${nextType}`);
      item.type = nextType;
    }
    if (!Array.isArray(item.representativeQueries) || item.representativeQueries.length < 2) {
      const label = item.displayName || "this resource";
      item.representativeQueries = [`What does ${label} provide?`, `How can an AI agent call ${label}?`];
      changes.push(`Entry[${idx}]: added 2 starter representativeQueries`);
    }
    return item;
  });

  if (src.collections && !src.entries) changes.push("Migrated deprecated top-level collections -> entries");

  const migratedJson = JSON.stringify(out, null, 2);
  const recheck = validateArdManifest(migratedJson);
  return {
    ok: true,
    migratedJson,
    changes,
    validation: recheck,
  };
}

export const SAMPLE_LEGACY_AI_CATALOG = JSON.stringify({
  specVersion: "0.2",
  host: { name: "Acme API", identifier: "did:web:api.acme.example" },
  entries: [
    {
      id: "urn:ai:api.acme.example:mcp",
      name: "Acme MCP Server",
      type: "application/mcp-server+json",
      url: "https://api.acme.example/.well-known/mcp/server-card.json",
    },
  ],
}, null, 2);
