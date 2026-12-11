/**
 * Safe, strictly read-only WebMCP tool registration for agenticresources.dev.
 *
 * Security invariants:
 *  - Every tool is pure, deterministic, read-only, and 100% browser-local (zero network, zero cookies, zero DOM mutations).
 *  - Feature-detects `document.modelContext || navigator.modelContext` (clean no-op when unsupported).
 *  - Strict runtime JSON Schema validation (rejects missing required fields, wrong types, bogus enums, and unknown keys).
 *  - Uses only WebMCP spec annotations (`readOnlyHint: true`, plus `untrustedContentHint: true` on tools echoing caller input).
 *  - Awaits `registerTool` cleanly and returns single-copy JSON text content (no duplicate payload).
 */

import { analyzeLighthouseReport } from "./lighthouse.js";
import { simulateRobots } from "./robots.js";
import { validateMcpOAuth } from "./mcp-oauth.js";
import { lintAgentInstructions } from "./agents-md.js";
import { migrateAiCatalogToArd, validateArdManifest } from "./ard.js";
import { buildAgentStackFiles } from "./bundle.js";

const registeredContexts = new WeakSet();

const READ_ONLY_UNTRUSTED = Object.freeze({
  readOnlyHint: true,
  untrustedContentHint: true,
});

function wrapResult(result) {
  return {
    content: [{ type: "text", text: JSON.stringify(result) }],
  };
}

export function validateToolArgs(rawArgs, schema) {
  if (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs)) {
    return { ok: false, code: "INVALID_ARGUMENTS", message: "Tool arguments must be a JSON object." };
  }
  const props = schema.properties || {};
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(rawArgs)) {
      if (!Object.hasOwn(props, key)) {
        return { ok: false, code: "INVALID_ARGUMENTS", message: `Unknown argument: ${key}` };
      }
    }
  }
  for (const req of schema.required || []) {
    if (!Object.hasOwn(rawArgs, req) || rawArgs[req] === undefined || rawArgs[req] === null) {
      return { ok: false, code: "INVALID_ARGUMENTS", message: `Missing required argument: ${req}` };
    }
  }
  for (const [key, spec] of Object.entries(props)) {
    if (!Object.hasOwn(rawArgs, key) || rawArgs[key] === undefined) continue;
    const val = rawArgs[key];
    if (spec.type === "string") {
      if (typeof val !== "string") {
        return { ok: false, code: "INVALID_ARGUMENTS", message: `Argument '${key}' must be a string.` };
      }
      if (spec.minLength && val.trim().length < spec.minLength) {
        return { ok: false, code: "INVALID_ARGUMENTS", message: `Argument '${key}' must be a non-empty string.` };
      }
    } else if (spec.type === "boolean") {
      if (typeof val !== "boolean") {
        return { ok: false, code: "INVALID_ARGUMENTS", message: `Argument '${key}' must be a boolean.` };
      }
    } else if (spec.type === "number") {
      if (typeof val !== "number" || !Number.isFinite(val)) {
        return { ok: false, code: "INVALID_ARGUMENTS", message: `Argument '${key}' must be a finite number.` };
      }
    }
    if (Array.isArray(spec.enum) && !spec.enum.includes(val)) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        message: `Argument '${key}' must be one of: ${spec.enum.join(", ")}.`,
      };
    }
  }
  return { ok: true };
}

function createSafeExecutor(schema, fn) {
  return async (rawArgs) => {
    const check = validateToolArgs(rawArgs, schema);
    if (!check.ok) {
      return wrapResult(check);
    }
    try {
      return wrapResult(fn(rawArgs));
    } catch (err) {
      return wrapResult({
        ok: false,
        code: "EXECUTION_ERROR",
        message: err && typeof err.message === "string" ? err.message.slice(0, 240) : "Unexpected tool execution error.",
      });
    }
  };
}

const RAW_TOOLS = [
  {
    name: "diagnose_lighthouse_agentic",
    description:
      "Diagnose a Chrome Lighthouse 13.7 Agentic Browsing JSON report locally (read-only) and return pass ratios, failing audits, and SPA soft-404 findings.",
    annotations: READ_ONLY_UNTRUSTED,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["report_json"],
      properties: {
        report_json: {
          type: "string",
          minLength: 1,
          description: "Raw Lighthouse JSON report text to analyze locally.",
        },
      },
    },
    run: (args) => analyzeLighthouseReport(args.report_json),
  },
  {
    name: "simulate_ai_robots_txt",
    description:
      "Simulate RFC 9309 robots.txt rules locally across 24 AI search, training, and live-fetch bots, detecting Content-Signal and Cloudflare Managed blocks.",
    annotations: READ_ONLY_UNTRUSTED,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["robots_txt"],
      properties: {
        robots_txt: {
          type: "string",
          description: "Full robots.txt file content to simulate (empty string is valid RFC 9309 allow-all).",
        },
        path: {
          type: "string",
          description: "Target URL path to evaluate (defaults to '/').",
        },
      },
    },
    run: (args) => simulateRobots(args.robots_txt, args.path ?? "/"),
  },
  {
    name: "validate_mcp_oauth_metadata",
    description:
      "Validate MCP OAuth 2.1 Protected Resource Metadata (RFC 9728), RFC 8414/OIDC server metadata, 401/403 WWW-Authenticate headers, or SEP-991 CIMD JSON locally.",
    annotations: READ_ONLY_UNTRUSTED,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["input"],
      properties: {
        input: {
          type: "string",
          minLength: 1,
          description: "JSON document or HTTP WWW-Authenticate header / response block to validate.",
        },
        mode: {
          type: "string",
          enum: ["auto", "rfc9728", "rfc8414", "www-authenticate", "cimd"],
          description: "Validation mode (defaults to 'auto').",
        },
      },
    },
    run: (args) => validateMcpOAuth(args.input, args.mode ?? "auto"),
  },
  {
    name: "lint_agent_instructions",
    description:
      "Audit AGENTS.md, CLAUDE.md, or SKILL.md locally for upfront token burn, offloadable linter rules, hidden prompt-injection patterns, and ../ path escapes.",
    annotations: READ_ONLY_UNTRUSTED,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["content"],
      properties: {
        content: {
          type: "string",
          minLength: 1,
          description: "Markdown content of AGENTS.md, CLAUDE.md, or SKILL.md.",
        },
        format: {
          type: "string",
          enum: ["auto", "agents-md", "claude-md", "skill-md"],
          description: "Instruction file format (defaults to 'auto').",
        },
      },
    },
    run: (args) => lintAgentInstructions(args.content, args.format ?? "auto"),
  },
  {
    name: "validate_ard_manifest",
    description:
      "Validate an Agentic Resource Discovery (/.well-known/ard.json) manifest locally with Chrome Lighthouse 13.7 ard-schema scoring parity.",
    annotations: READ_ONLY_UNTRUSTED,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["manifest_json"],
      properties: {
        manifest_json: {
          type: "string",
          minLength: 1,
          description: "Raw JSON string of /.well-known/ard.json or /.well-known/ai-catalog.json.",
        },
      },
    },
    run: (args) => validateArdManifest(args.manifest_json),
  },
  {
    name: "migrate_ai_catalog_to_ard",
    description:
      "Upgrade a legacy /.well-known/ai-catalog.json manifest to ARD v0.91 structure while preserving custom fields and reporting skipped or normalized items.",
    annotations: READ_ONLY_UNTRUSTED,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["legacy_json"],
      properties: {
        legacy_json: {
          type: "string",
          minLength: 1,
          description: "Raw JSON string of a legacy ai-catalog.json manifest.",
        },
        fallback_domain: {
          type: "string",
          description: "Optional fallback domain used if host.identifier is missing (defaults to 'example.com').",
        },
      },
    },
    run: (args) => migrateAiCatalogToArd(args.legacy_json, args.fallback_domain || "example.com"),
  },
  {
    name: "generate_well_known_stack",
    description:
      "Generate a complete agent-ready file set (.well-known/ard.json, api-catalog, MCP/A2A cards, llms.txt, AGENTS.md, robots.txt, and Cloudflare/Vercel headers) as structured JSON.",
    annotations: READ_ONLY_UNTRUSTED,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["domain"],
      properties: {
        domain: {
          type: "string",
          minLength: 1,
          description: "Target website hostname (e.g. 'acme.dev').",
        },
        site_name: {
          type: "string",
          description: "Human-readable site or product name.",
        },
        description: {
          type: "string",
          description: "One-line description of what agents can read or call on the site.",
        },
        site_type: {
          type: "string",
          enum: ["saas", "docs", "commerce"],
          description: "Site archetype controlling default manifest entries (defaults to 'saas').",
        },
        host_platform: {
          type: "string",
          enum: ["cloudflare", "vercel"],
          description: "Hosting platform for generated header rules (defaults to 'cloudflare').",
        },
        mcp_url: {
          type: "string",
          description: "Optional HTTPS MCP endpoint URL (defaults to https://<domain>/mcp when include_mcp is true).",
        },
        include_mcp: {
          type: "boolean",
          description: "Whether to include /.well-known/mcp/server-card.json.",
        },
        include_a2a: {
          type: "boolean",
          description: "Whether to include /.well-known/agent-card.json.",
        },
        allow_training: {
          type: "boolean",
          description: "Whether robots.txt and Content-Signal allow AI training (defaults to false).",
        },
      },
    },
    run: (args) =>
      buildAgentStackFiles({
        domain: args.domain,
        siteName: args.site_name,
        description: args.description,
        siteType: args.site_type,
        hostPlatform: args.host_platform,
        mcpUrl: args.mcp_url,
        includeMcp: args.include_mcp,
        includeA2a: args.include_a2a,
        allowTraining: args.allow_training,
      }),
  },
];

export const WEBMCP_TOOL_DEFINITIONS = Object.freeze(
  RAW_TOOLS.map((t) =>
    Object.freeze({
      name: t.name,
      description: t.description,
      annotations: t.annotations,
      inputSchema: t.inputSchema,
      execute: createSafeExecutor(t.inputSchema, t.run),
    }),
  ),
);

export function resolveModelContext(env = globalThis) {
  const docMc = env && env.document && env.document.modelContext ? env.document.modelContext : null;
  if (docMc && typeof docMc.registerTool === "function") return { mc: docMc, surface: "document.modelContext" };
  const navMc = env && env.navigator && env.navigator.modelContext ? env.navigator.modelContext : null;
  if (navMc && typeof navMc.registerTool === "function") return { mc: navMc, surface: "navigator.modelContext" };
  return { mc: null, surface: null };
}

export async function registerWebMcpTools(env = globalThis) {
  const { mc, surface } = resolveModelContext(env);
  if (!mc) {
    return { supported: false, surface: null, registered: [], errors: [] };
  }
  if (registeredContexts.has(mc)) {
    return { supported: true, surface, registered: WEBMCP_TOOL_DEFINITIONS.map((t) => t.name), alreadyRegistered: true, errors: [] };
  }
  registeredContexts.add(mc);

  const registered = [];
  const errors = [];
  for (const tool of WEBMCP_TOOL_DEFINITIONS) {
    try {
      await mc.registerTool({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: tool.annotations,
        execute: tool.execute,
      });
      registered.push(tool.name);
    } catch (err) {
      errors.push({ name: tool.name, message: err && err.message ? String(err.message) : "registerTool failed" });
    }
  }
  if (registered.length === 0) {
    registeredContexts.delete(mc);
  }
  return { supported: true, surface, registered, errors };
}
