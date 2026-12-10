# agenticresources.dev

100% browser-local problem-solving workbench for the Agentic Web — companion to [agenticweb.wiki](https://agenticweb.wiki/) (encyclopedia, analytics, and read-only MCP server).

## Wave 1 Tools
- `/` — All-in-One `.well-known/` Stack ZIP Builder
- `/lighthouse-agentic-browsing/` — Chrome Lighthouse 13.7 Agentic Browsing JSON Debugger & SPA Soft-404 Fix Recipes
- `/robots-ai/` — RFC 9309 20-Bot AI Crawler Simulator + `Content-Signal` / `Agentmap:` Builder
- `/mcp-oauth/` — MCP OAuth 2.1 / RFC 9728 / RFC 8414 / SEP-991 CIMD Debugger
- `/agents-md/` — `AGENTS.md` / `CLAUDE.md` / `SKILL.md` Bloat Linter, Prompt-Injection Scanner & Converter
- `/ard/` — ARD v0.91 Conformance Validator & `ai-catalog.json` → `ard.json` Migrator

## Security & Architecture
- **Zero backend endpoints, zero outbound `fetch()`, zero KV/DB writes.**
- All tool engines (`src/engine/*.js`) run deterministically in the visitor's browser under strict CSP (`form-action 'none'; frame-ancestors 'none'`).
- Served via a thin Cloudflare Workers Assets wrapper (`src/worker.ts`) with exact `application/ard+json` MIME types, `Link: </.well-known/ard.json>; rel="ard"`, real 404s on missing `/.well-known/*`, and enum-only Analytics Engine telemetry.

## Build, Test & Deploy
```bash
npm run build
npm test
npm run deploy
```
