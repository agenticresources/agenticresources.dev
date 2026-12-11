/**
 * ARD v0.91 Conformance Validator (aligned 1:1 with Chrome Lighthouse third-party/ard/ard.js
 * and ard-entry.schema.json) + Lossless Legacy ai-catalog.json -> ard.json Migrator.
 */

import { isValidHttpsUrl, isValidUri, normalizeDomain, safeJsonParse, scanHostileText } from "./security.js";

const URN_COMPONENT = "(?:[a-zA-Z0-9._~!$&'()*+,;=@/-]|%[0-9a-fA-F]{2})+";
const URN_REGEX = new RegExp(`^urn:air:(?<publisher>[a-zA-Z0-9.-]+):(?<name>${URN_COMPONENT})(?::(?<kind>${URN_COMPONENT}))?$`);

const RESTRICTED_NAME = "[0-9A-Za-z][0-9A-Za-z!#$&^_.+\\-]{0,126}";
const TOKEN = "[!#$%&'*+\\-.^_`|~0-9A-Za-z]+";
const QUOTED_STRING = '"(?:[\\t !#-\\[\\]-~]|\\\\[\\t !-~])*"';
const MEDIA_TYPE_REGEX = new RegExp(
  `^(?<type>${RESTRICTED_NAME})/(?<subtype>${RESTRICTED_NAME})(?<parameters>(?:[ \\t]*;[ \\t]*${TOKEN}[ \\t]*=[ \\t]*(?:${TOKEN}|${QUOTED_STRING}))*)$`
);
const MEDIA_TYPE_PARAM_REGEX = new RegExp(`[ \\t]*;[ \\t]*(?<name>${TOKEN})[ \\t]*=[ \\t]*(?<value>${TOKEN}|${QUOTED_STRING})`, "g");

const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;

export const STANDARD_MEDIA_TYPES = [
  "application/ai-catalog+json",
  "application/agent-card+json",
  "application/a2a-agent-card+json",
  "application/mcp-server-card+json",
  "application/agent-skills+json",
  "application/agent-skills+md",
  "application/agent-skills+zip",
  "application/agent-skills+gzip",
  'text/markdown; profile="urn:air:agent-skills"',
  "application/agent-plugins+zip",
  "application/agent-plugins+gzip",
  "application/ai-registry",
  "application/ai-registry+json",
];

const DEPRECATED_MEDIA_TYPES = new Map([
  ["application/mcp-server+json", "application/mcp-server-card+json"],
]);

function parseMediaType(mediaType) {
  const m = MEDIA_TYPE_REGEX.exec(mediaType);
  if (!m || !m.groups) return null;
  const base = `${m.groups.type.toLowerCase()}/${m.groups.subtype.toLowerCase()}`;
  const params = [...m.groups.parameters.matchAll(MEDIA_TYPE_PARAM_REGEX)]
    .map((p) => [p.groups.name.toLowerCase(), p.groups.value])
    .sort((a, b) => (a[0] !== b[0] ? (a[0] < b[0] ? -1 : 1) : (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)));
  const names = params.map(([n]) => n);
  if (names.length !== new Set(names).size) return null;
  return [base, params];
}

const STANDARD_PARSED = STANDARD_MEDIA_TYPES.map((t) => parseMediaType(t));
const STANDARD_KEYS = new Set(STANDARD_PARSED.map((p) => JSON.stringify(p)));
const STANDARD_BASE = new Set(STANDARD_PARSED.map(([b]) => b));
const STANDARD_PARAMS_BY_BASE = new Map(STANDARD_PARSED.map(([b, p]) => [b, new Map(p)]));

export function classifyArdMediaType(mediaType) {
  if (typeof mediaType !== "string") {
    return { severity: "warning", code: "INVALID_MEDIA_TYPE", message: "Media type must be a string." };
  }
  const parsed = parseMediaType(mediaType);
  if (!parsed) {
    return { severity: "warning", code: "INVALID_MEDIA_TYPE", message: `Media type "${mediaType}" is not a valid IANA media type.` };
  }
  const [base, params] = parsed;
  if (STANDARD_KEYS.has(JSON.stringify(parsed))) return null;

  if (DEPRECATED_MEDIA_TYPES.has(base)) {
    return {
      severity: "warning",
      code: "DEPRECATED_MEDIA_TYPE",
      message: `Media type "${mediaType}" was renamed by ADR-0008. Use "${DEPRECATED_MEDIA_TYPES.get(base)}" (Lighthouse 0.9 warning).`,
    };
  }

  if (STANDARD_BASE.has(base)) {
    const expected = STANDARD_PARAMS_BY_BASE.get(base);
    const actual = new Map(params);
    const missing = [...expected].filter(([k, v]) => actual.get(k) !== v).map(([k, v]) => `${k}=${v}`);
    const extra = params.filter(([k, v]) => expected.get(k) !== v).map(([k]) => k);
    const diffs = [];
    if (missing.length) diffs.push(`missing required parameters: ${missing.join(", ")}`);
    if (extra.length) diffs.push(`unrecognized parameters: ${extra.join(", ")}`);
    return {
      severity: "warning",
      code: "MEDIA_TYPE_PARAM_MISMATCH",
      message: `Media type "${mediaType}" is based on "${base}" but has ${diffs.join("; ")} (drops Lighthouse score to 0.9).`,
    };
  }

  if (base.startsWith("application/")) {
    return {
      severity: "info",
      code: "APPLICATION_EXTENSION_TYPE",
      message: `Media type "${mediaType}" is a valid application/* extension type (permitted by ARD; Lighthouse score 1.0).`,
    };
  }

  return {
    severity: "warning",
    code: "NON_STANDARD_MEDIA_TYPE",
    message: `Media type "${mediaType}" is not a standard ARD discovery type or application/* extension — Lighthouse scores this 0.9.`,
  };
}

export function validateArdManifest(rawText) {
  const parsed = safeJsonParse(rawText);
  if (!parsed.ok) {
    return {
      ok: false,
      lighthouseScore: 0,
      errors: [{ code: parsed.code, path: "$", message: parsed.message }],
      warnings: [],
      infos: [],
      entryCount: 0,
    };
  }

  const doc = parsed.value;
  const errors = [];
  const warnings = [];
  const infos = [];

  for (const h of scanHostileText(rawText)) {
    (h.severity === "error" ? errors : warnings).push({ code: h.code, path: "$", message: h.message });
  }

  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return {
      ok: false,
      lighthouseScore: 0,
      errors: [{ code: "ROOT_NOT_OBJECT", path: "$", message: "ARD manifest root must be a JSON object containing an `entries` array." }],
      warnings,
      infos,
      entryCount: 0,
    };
  }

  if (Object.hasOwn(doc, "collections")) {
    warnings.push({ code: "DEPRECATED_COLLECTIONS", path: "/collections", message: "Top-level `collections` is deprecated in ARD v0.91 — flatten items into `entries` (Lighthouse 0.9 warning)." });
  }

  if (Object.hasOwn(doc, "specVersion") && doc.specVersion !== undefined) {
    if (doc.specVersion === "1.0") {
      infos.push({
        code: "SPEC_VERSION_NOTE",
        path: "/specVersion",
        message: 'ARD v0.91 ignores top-level specVersion (transport-defined); "1.0" maintains dual compatibility with AI Catalog 1.0.',
      });
    } else {
      infos.push({
        code: "SPEC_VERSION_NON_1_0",
        path: "/specVersion",
        message: `specVersion is ${JSON.stringify(doc.specVersion)}; ARD v0.91 ignores it (no Lighthouse penalty), but AI Catalog 1.0 expects "1.0".`,
      });
    }
  }

  // Lighthouse ignores top-level transport-defined members like `host` -> info only, not a 0.9 warning
  if (doc.host && typeof doc.host === "object" && Object.hasOwn(doc.host, "name") && !Object.hasOwn(doc.host, "displayName")) {
    infos.push({ code: "LEGACY_HOST_NAME", path: "/host/name", message: "Top-level `host` is ignored by ARD v0.91 (no Lighthouse penalty), though `host.displayName` is preferred for AI Catalog 1.0." });
  }

  if (!Array.isArray(doc.entries)) {
    errors.push({ code: "MISSING_ENTRIES_ARRAY", path: "/entries", message: "Manifest must contain a top-level `entries` array." });
    return { ok: false, lighthouseScore: 0, errors, warnings, infos, entryCount: 0 };
  }

  const seenIds = new Set();
  doc.entries.forEach((entry, idx) => {
    const base = `/entries/${idx}`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push({ code: "ENTRY_NOT_OBJECT", path: base, message: "Entry must be a JSON object." });
      return;
    }

    if (Object.hasOwn(entry, "id") && !Object.hasOwn(entry, "identifier")) {
      errors.push({ code: "LEGACY_ENTRY_ID", path: `${base}/id`, message: "Legacy `id` field found — ARD requires `identifier` (`urn:air:<publisher>:<name>[:<kind>]`)." });
    } else if (typeof entry.identifier !== "string" || !entry.identifier.trim()) {
      errors.push({ code: "MISSING_IDENTIFIER", path: `${base}/identifier`, message: "Required field `identifier` is missing." });
    } else {
      if (entry.identifier.startsWith("urn:ai:")) {
        errors.push({ code: "LEGACY_URN_AI_PREFIX", path: `${base}/identifier`, message: "Legacy `urn:ai:` prefix found — ARD requires `urn:air:<publisher>:<name>[:<kind>]`." });
      } else if (!URN_REGEX.test(entry.identifier)) {
        errors.push({ code: "INVALID_URN_AIR", path: `${base}/identifier`, message: "Invalid URN; must match `urn:air:<publisher>:<name>[:<kind>]` (2 or 3 components after `urn:air:`)." });
      }
      if (seenIds.has(entry.identifier)) {
        infos.push({ code: "DUPLICATE_IDENTIFIER", path: `${base}/identifier`, message: "Duplicate `identifier` in manifest (Lighthouse 13.7 still scores 1.0, but identifiers should be unique)." });
      }
      seenIds.add(entry.identifier);
    }

    if (typeof entry.displayName !== "string" || !entry.displayName.trim()) {
      errors.push({ code: "MISSING_DISPLAY_NAME", path: `${base}/displayName`, message: "Required field `displayName` is missing." });
    }

    if (typeof entry.type !== "string" || !entry.type.trim()) {
      errors.push({ code: "MISSING_TYPE", path: `${base}/type`, message: "Required field `type` (IANA media type) is missing." });
    } else {
      const diag = classifyArdMediaType(entry.type);
      if (diag) {
        if (diag.severity === "info") infos.push({ code: diag.code, path: `${base}/type`, message: diag.message });
        else warnings.push({ code: diag.code, path: `${base}/type`, message: diag.message });
      }
    }

    // Strict Value-or-Reference rule + ard-entry.schema.json types (url: format uri, data: object)
    const hasUrl = Object.hasOwn(entry, "url") && entry.url !== undefined;
    const hasData = Object.hasOwn(entry, "data") && entry.data !== undefined;
    if (hasUrl && hasData) {
      errors.push({ code: "BOTH_URL_AND_DATA", path: base, message: "Constraint violation: both `url` and `data` provided. Must provide exactly one." });
    } else if (!hasUrl && !hasData) {
      errors.push({ code: "MISSING_URL_OR_DATA", path: base, message: "Constraint violation: neither `url` nor `data` provided. Must provide exactly one." });
    } else if (hasUrl) {
      if (!isValidUri(entry.url)) {
        errors.push({ code: "INVALID_ENTRY_URL", path: `${base}/url`, message: "`url` must be a valid URI (RFC 3986)." });
      } else if (!isValidHttpsUrl(entry.url)) {
        infos.push({ code: "NON_HTTPS_URL", path: `${base}/url`, message: "`url` uses non-HTTPS scheme; valid per ard-entry.schema.json (Lighthouse score unaffected), but HTTPS is strongly recommended in production." });
      }
    } else if (hasData && (!entry.data || typeof entry.data !== "object" || Array.isArray(entry.data))) {
      errors.push({ code: "INVALID_INLINE_DATA", path: `${base}/data`, message: "`data` must be a JSON object per ard-entry.schema.json." });
    }

    // Schema type checks matching Chrome Lighthouse Ajv ArdEntry schema
    if (Object.hasOwn(entry, "capabilities") && entry.capabilities !== undefined) {
      if (!Array.isArray(entry.capabilities) || !entry.capabilities.every((c) => typeof c === "string")) {
        errors.push({ code: "INVALID_CAPABILITIES_TYPE", path: `${base}/capabilities`, message: "`capabilities` must be an array of strings per ard-entry.schema.json." });
      }
    }
    if (Object.hasOwn(entry, "tags") && entry.tags !== undefined) {
      if (!Array.isArray(entry.tags) || !entry.tags.every((t) => typeof t === "string")) {
        errors.push({ code: "INVALID_TAGS_TYPE", path: `${base}/tags`, message: "`tags` must be an array of strings per ard-entry.schema.json." });
      }
    }
    if (Object.hasOwn(entry, "updatedAt") && entry.updatedAt !== undefined) {
      if (typeof entry.updatedAt !== "string" || !ISO_DATETIME_RE.test(entry.updatedAt)) {
        errors.push({ code: "INVALID_UPDATED_AT", path: `${base}/updatedAt`, message: "`updatedAt` must be an ISO 8601 date-time string." });
      }
    }
    if (Object.hasOwn(entry, "metadata") && entry.metadata !== undefined) {
      if (!entry.metadata || typeof entry.metadata !== "object" || Array.isArray(entry.metadata)) {
        errors.push({ code: "INVALID_METADATA_TYPE", path: `${base}/metadata`, message: "`metadata` must be a JSON object." });
      } else {
        for (const [mk, mv] of Object.entries(entry.metadata)) {
          if (mv !== null && !["string", "number", "boolean"].includes(typeof mv)) {
            errors.push({ code: "INVALID_METADATA_VALUE", path: `${base}/metadata/${mk}`, message: "`metadata` values must be string, number, boolean, or null." });
          }
        }
      }
    }

    const q = entry.representativeQueries;
    if (q === undefined || q === null) {
      warnings.push({ code: "MISSING_REPRESENTATIVE_QUERIES", path: `${base}/representativeQueries`, message: "No `representativeQueries` — entry won't be indexed by ARD search (Lighthouse 0.9 warning)." });
    } else if (!Array.isArray(q)) {
      errors.push({ code: "INVALID_REPRESENTATIVE_QUERIES", path: `${base}/representativeQueries`, message: "`representativeQueries` must be an array of strings." });
    } else {
      if (q.length < 2 || q.length > 5) {
        warnings.push({ code: "REPRESENTATIVE_QUERIES_RANGE", path: `${base}/representativeQueries`, message: `\`representativeQueries\` has ${q.length} item(s); 2-5 recommended (Lighthouse 0.9 warning).` });
      }
      q.forEach((item, qi) => {
        if (typeof item !== "string") {
          errors.push({ code: "NON_STRING_QUERY", path: `${base}/representativeQueries/${qi}`, message: "Every item in `representativeQueries` must be a string." });
        }
      });
    }

    // Check both `TrustManifest` (schema) and `trustManifest` (Lighthouse ard.js)
    for (const tmKey of ["trustManifest", "TrustManifest"]) {
      if (Object.hasOwn(entry, tmKey) && entry[tmKey] !== undefined && entry[tmKey] !== null) {
        const tm = entry[tmKey];
        if (typeof tm !== "object" || Array.isArray(tm) || typeof tm.identity !== "string" || !tm.identity.trim()) {
          errors.push({ code: "INVALID_TRUST_MANIFEST", path: `${base}/${tmKey}`, message: `\`${tmKey}\`, when present, must be an object with a non-empty string \`identity\`.` });
        }
      }
    }
  });

  const lighthouseScore = errors.length > 0 ? 0 : (warnings.length > 0 ? 0.9 : 1);
  return {
    ok: errors.length === 0,
    lighthouseScore,
    errors,
    warnings,
    infos,
    entryCount: doc.entries.length,
  };
}

/**
 * Lossless migrator: strips UTF-8 BOM, preserves unknown top-level/host/entry fields,
 * flattens nested collections, preserves existing real queries, removes stale `id`
 * beside `identifier`, deduplicates colliding identifiers, and warns on non-object entries.
 */
export function migrateAiCatalogToArd(rawText, fallbackDomain = "example.com") {
  const changes = [];
  const warnings = [];
  let text = String(rawText ?? "");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
    changes.push("Stripped leading UTF-8 BOM (U+FEFF)");
  }

  const parsed = safeJsonParse(text);
  if (!parsed.ok) return { ok: false, code: parsed.code, message: parsed.message };
  const src = parsed.value;
  if (!src || typeof src !== "object") return { ok: false, code: "ROOT_NOT_OBJECT", message: "Input must be a JSON object or array." };

  const cleanDomain = normalizeDomain(fallbackDomain) || "example.com";
  const collected = [];

  function flattenNodes(list, inheritedTag = null, sourceLabel = "entries") {
    list.forEach((node, idx) => {
      if (!node || typeof node !== "object" || Array.isArray(node)) {
        warnings.push(`Skipped non-object item at ${sourceLabel}[${idx}] (${node === null ? "null" : typeof node})`);
        return;
      }
      const tag = typeof node.name === "string" ? node.name : (typeof node.displayName === "string" ? node.displayName : inheritedTag);
      const nested = Array.isArray(node.entries) ? node.entries : (Array.isArray(node.items) ? node.items : null);
      if (nested) {
        flattenNodes(nested, tag, `${sourceLabel}[${idx}].entries`);
        if (Array.isArray(node.collections)) flattenNodes(node.collections, tag, `${sourceLabel}[${idx}].collections`);
      } else {
        collected.push({ entry: node, inheritedTag });
      }
    });
  }

  let out;
  if (Array.isArray(src)) {
    out = { specVersion: "1.0" };
    flattenNodes(src, null, "root");
    changes.push("Wrapped bare entry array into ARD root object with entries[]");
  } else {
    out = { ...src, specVersion: "1.0" };
    if (src.specVersion !== "1.0") {
      changes.push(`Normalized specVersion ${src.specVersion !== undefined ? JSON.stringify(src.specVersion) + " " : ""}-> "1.0"`);
    }
    if (src.host && typeof src.host === "object" && !Array.isArray(src.host)) {
      const nextHost = { ...src.host };
      if (Object.hasOwn(nextHost, "name") && !Object.hasOwn(nextHost, "displayName")) {
        nextHost.displayName = nextHost.name;
        delete nextHost.name;
        changes.push("Renamed host.name -> host.displayName (preserved all other host fields)");
      }
      out.host = nextHost;
    }
    // Keep top-level entries intact (never flatten custom `items`/`entries` fields on real entries!)
    if (Array.isArray(src.entries)) {
      src.entries.forEach((e, idx) => {
        if (!e || typeof e !== "object" || Array.isArray(e)) {
          warnings.push(`Skipped non-object item at entries[${idx}] (${e === null ? "null" : typeof e})`);
          return;
        }
        collected.push({ entry: e, inheritedTag: null });
      });
    }
    if (Array.isArray(src.collections)) {
      const before = collected.length;
      flattenNodes(src.collections, null, "collections");
      delete out.collections;
      changes.push(`Flattened ${collected.length - before} nested entry(ies) from deprecated collections[] into entries[]`);
    }
  }

  const usedIds = new Set();
  out.entries = collected.map(({ entry: e, inheritedTag }, idx) => {
    const item = { ...e };
    if (!item["@context"]) {
      item["@context"] = "https://agenticresourcediscovery.org/context/v1";
      changes.push(`Entry[${idx}]: added @context`);
    }
    if (Object.hasOwn(item, "id")) {
      if (!Object.hasOwn(item, "identifier") || !item.identifier) {
        item.identifier = item.id;
        changes.push(`Entry[${idx}]: renamed id -> identifier`);
      } else {
        changes.push(`Entry[${idx}]: removed redundant legacy id alongside identifier`);
      }
      delete item.id;
    }
    if (typeof item.identifier === "string" && item.identifier.startsWith("urn:ai:")) {
      item.identifier = item.identifier.replace(/^urn:ai:/, "urn:air:");
      changes.push(`Entry[${idx}]: upgraded urn:ai: -> urn:air:`);
    }
    if (typeof item.identifier !== "string" || !URN_REGEX.test(item.identifier)) {
      const slug = String(item.displayName || item.name || `resource-${idx + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      item.identifier = `urn:air:${cleanDomain}:${slug || `resource-${idx + 1}`}`;
      changes.push(`Entry[${idx}]: normalized identifier to ${item.identifier}`);
    }
    // Disambiguate colliding identifiers so migrated output validates cleanly
    if (usedIds.has(item.identifier)) {
      let suffix = 2;
      let candidate = `${item.identifier}-${suffix}`;
      while (usedIds.has(candidate)) {
        suffix += 1;
        candidate = `${item.identifier}-${suffix}`;
      }
      changes.push(`Entry[${idx}]: disambiguated duplicate identifier -> ${candidate}`);
      item.identifier = candidate;
    }
    usedIds.add(item.identifier);

    if (!item.displayName && item.name) {
      item.displayName = item.name;
      delete item.name;
      changes.push(`Entry[${idx}]: renamed name -> displayName`);
    }
    if (!item.type && item.mediaType) {
      item.type = item.mediaType;
      delete item.mediaType;
      changes.push(`Entry[${idx}]: renamed pre-ADR-0014 mediaType -> type`);
    }
    if (DEPRECATED_MEDIA_TYPES.has(item.type)) {
      const nextType = DEPRECATED_MEDIA_TYPES.get(item.type);
      changes.push(`Entry[${idx}]: upgraded type ${item.type} -> ${nextType}`);
      item.type = nextType;
    }
    if (inheritedTag) {
      const existingTags = Array.isArray(item.tags) ? item.tags : [];
      if (!existingTags.includes(inheritedTag)) {
        item.tags = [...existingTags, inheritedTag];
      }
    }
    // Preserve existing valid string queries instead of overwriting them!
    const existingQueries = Array.isArray(item.representativeQueries)
      ? item.representativeQueries.filter((q) => typeof q === "string" && q.trim())
      : [];
    if (existingQueries.length < 2) {
      const label = item.displayName || "this resource";
      const fallbacks = [`What does ${label} provide?`, `How can an AI agent call ${label}?`];
      const nextQueries = [...existingQueries];
      for (const fb of fallbacks) {
        if (nextQueries.length >= 2) break;
        if (!nextQueries.includes(fb)) nextQueries.push(fb);
      }
      item.representativeQueries = nextQueries;
      changes.push(`Entry[${idx}]: padded representativeQueries to ${nextQueries.length} (preserved ${existingQueries.length} existing)`);
    }
    return item;
  });

  const migratedJson = JSON.stringify(out, null, 2);
  const recheck = validateArdManifest(migratedJson);
  return {
    ok: true,
    migratedJson,
    changes,
    warnings,
    validation: recheck,
  };
}

export const SAMPLE_LEGACY_AI_CATALOG = JSON.stringify({
  specVersion: "0.2",
  host: { name: "Acme API", identifier: "did:web:api.acme.example", contact: "ops@acme.example" },
  collections: [
    {
      name: "mcp-tools",
      entries: [
        {
          id: "urn:ai:api.acme.example:mcp",
          name: "Acme MCP Server",
          mediaType: "application/mcp-server+json",
          url: "https://api.acme.example/mcp/server-card",
          customOwner: "platform-team",
        },
      ],
    },
  ],
}, null, 2);
