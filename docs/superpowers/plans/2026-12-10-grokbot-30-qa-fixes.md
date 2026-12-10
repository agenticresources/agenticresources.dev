# agenticresources.dev 30-Item QA Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task with strict RED→GREEN TDD and one final cross-family Opus 5.5 review.

**Goal:** Resolve all 30 verified QA findings across the `agenticresources.dev` deterministic tool engines, static HTML/CSS/UI build, and Cloudflare Workers Assets edge layer while maintaining zero backend endpoints, zero outbound `fetch()`, zero inline styles under strict CSP, and 100% Chrome Lighthouse 13.7 parity.

**Architecture:** Six pure-ESM browser-local engines (`src/engine/*.js`) paired with a static HTML/asset generator (`scripts/build-site.mjs`), DOM-safe controller (`static/ui.js`), and thin Cloudflare Assets Worker (`src/worker.ts`). Every bug fix starts with a failing unit test in `test/*.test.mjs`, followed by minimal implementation, full green test run, and atomic git commit.

**Tech Stack:** Node 22 (`node --test`), Vanilla ESM JS, TypeScript (`wrangler`, `@cloudflare/workers-types`), Cloudflare Workers Assets.

**Spec:** Grokbot 30-item QA report (2026-12-10) + Chrome Lighthouse `core/audits/agentic/{ard-schema,llms-txt}.js` + `third-party/ard/{ard.js,spec/schemas/ard-entry.schema.json}` + RFC 9309 + RFC 9728 / MCP `2026-07-28` + SEP-2127 Final (2026-10-06).

## Global Constraints
- Zero outbound `fetch()` in `src/worker.ts` or browser JS (zero SSRF).
- Zero `innerHTML` / `outerHTML` / `eval` / `document.write` in `static/ui.js`.
- Zero inline `style="..."` attributes in any generated `dist/**/*.html` (strict CSP `style-src 'self'`).
- Zero OPSEC hits under `/home/jack/Projects/belgravia/instances/homelab-secops/secops opsec-scan --mode belgravia`.
- `specVersion` ruling (Item #16): retain `"specVersion": "1.0"` on emitted manifests (valid in AI Catalog 1.0, ignored/valid 1.0 in Chrome Lighthouse ARD v0.91, zero warnings in `agenticweb.wiki`) and explain this explicitly in ARD validator info output.

## Review Focus
- Percent-encoded paths & full URLs pasted into `robots.txt` simulator with mixed-case product tokens.
- CRLF / newline injection in domain fields across `robots.js` and `mcp-oauth.js`.
- Multiple comma/newline-separated `WWW-Authenticate` challenges and custom-scheme native OAuth redirects (`claude://`, `cursor://`).
- Legitimate security docs in `AGENTS.md` mentioning `.ssh` or `exfiltrate`, emoji ZWJ sequences, CRLF frontmatter, and CJK token counting.
- Worker `301` (not `307`) on `/ard` and `/index.html`, and real HTTP `404` on `/404` and `/404.html`.

---

### Task 1: Security Primitives, BOM, CJK Tokens & ARD Validator/Migrator Parity (Items #1–#4, #15, #16, #29, #30-CJK)
**Files:**
- Modify: `src/engine/security.js`, `src/engine/ard.js`
- Test: `test/engine.test.mjs`

**Interfaces:**
- Produces: `safeJsonParse(raw, opts)` (returns `UTF8_BOM_DETECTED` on leading `\uFEFF`, permits safe literal `constructor` key while still blocking `__proto__`), `estimateTokens(str)` (CJK-aware), `validateArdManifest(raw)` (matches Lighthouse `ard-entry.schema.json`: errors on string `capabilities`/`tags`, non-object `data`, invalid `updatedAt`; allows `http://` URI as `info`; treats `host.name` as `info`), `migrateAiCatalogToArd(raw, fallbackDomain)` (keeps 1 existing real query and appends 1 complement; normalizes `fallbackDomain`; strips BOM; warns/skips string/`null` entries; removes redundant `id` beside `identifier`; deduplicates colliding `identifier`s).

- [ ] **Step 1:** Add failing tests in `test/engine.test.mjs` for items #1–#4, #15, #16, #29, and CJK `estimateTokens`.
- [ ] **Step 2:** Run `npm test` — confirm new assertions FAIL.
- [ ] **Step 3:** Implement fixes in `src/engine/security.js` and `src/engine/ard.js`.
- [ ] **Step 4:** Run `npm test` — confirm PASS.
- [ ] **Step 5:** Commit `fix(ard,security): align ARD validator with Lighthouse schema, lossless migrator, BOM & CJK tokens`.

---

### Task 2: Robots Simulator/Builder & MCP OAuth/CIMD Hardening (Items #7, #8, #9, #14, #18)
**Files:**
- Modify: `src/engine/robots.js`, `src/engine/mcp-oauth.js`
- Test: `test/engine.test.mjs`

**Interfaces:**
- Produces: `AI_BOTS` (adds `OAI-AdsBot`, `Meta-WebIndexer`, `Meta-ExternalFetcher`, `Claude-Agent` + `mayIgnoreRobots` flag), `simulateRobots(raw, targetPathOrUrl)` (exact case-insensitive product token matching so `Claude` does not match `ClaudeBot`; strips scheme/host from full URLs and normalizes percent-encoding), `generateRobotsTxt({ domain, ... })` (sanitizes `domain` via `normalizeDomain`, zero CRLF injection), `validateMcpOAuth(raw, mode)` (custom schemes `claude://`/`cursor://`, `http://localhost:8080` without trailing slash, rejects userinfo/dot-segments/`client_secret`, parses multiple `WWW-Authenticate` challenges), `generateRfc9728Template({ domain, mcpPath, issuer })` (sanitizes domain/path/issuer against `https://https://` and CRLF).

- [ ] **Step 1:** Add failing tests in `test/engine.test.mjs` for items #7, #8, #9, #14, #18.
- [ ] **Step 2:** Run `npm test` — confirm new assertions FAIL.
- [ ] **Step 3:** Implement fixes in `src/engine/robots.js` and `src/engine/mcp-oauth.js`.
- [ ] **Step 4:** Run `npm test` — confirm PASS.
- [ ] **Step 5:** Commit `fix(robots,mcp-oauth): exact RFC 9309 bot matching, CRLF guards, multi-challenge OAuth & CIMD checks`.

---

### Task 3: AGENTS.md / SKILL.md Linter & Lighthouse Fixer / Nginx Recipe (Items #10, #11, #12, #13, #20, #30)
**Files:**
- Modify: `src/engine/agents-md.js`, `src/engine/lighthouse.js`, `src/engine/security.js`
- Test: `test/engine.test.mjs`

**Interfaces:**
- Produces: `lintAgentInstructions(raw, format)` (handles CRLF `\r\n` frontmatter, multi-line `>-`/`|` YAML descriptions, precision hostile-text rules avoiding `.ssh`/`exfiltrate`/emoji-ZWJ false positives, hard errors for oversized `SKILL.md` > 500 lines / > 5000 tokens or `description > 1024` chars), `convertInstructionFormat(raw, target, skillName)` (strips leading Markdown bullet `- ` / `* ` and YAML-quotes `description`), `analyzeLighthouseReport(raw)` (`\b429\b` with HTTP context so `"14290 bytes"` never false-triggers; `scoreDisplayMode === "error"` excluded from pass ratio), `SOFT_404_RECIPES.nginx` (adds `types {}` before `default_type`), `SAMPLE_BROKEN_LIGHTHOUSE` (`lighthouseVersion: "13.7.0"`).

- [ ] **Step 1:** Add failing tests in `test/engine.test.mjs` for items #10, #11, #12, #13, #20, #30.
- [ ] **Step 2:** Run `npm test` — confirm new assertions FAIL.
- [ ] **Step 3:** Implement fixes in `src/engine/security.js`, `src/engine/agents-md.js`, and `src/engine/lighthouse.js`.
- [ ] **Step 4:** Run `npm test` — confirm PASS.
- [ ] **Step 5:** Commit `fix(agents-md,lighthouse): CRLF/YAML frontmatter, precision injection scan, 429/error audits, Nginx types {}`.

---

### Task 4: Stack Builder Explicit Opt-Ins, Validation & Real ZIP Timestamps (Items #5, #6, #19, #27)
**Files:**
- Modify: `src/engine/bundle.js`
- Test: `test/engine.test.mjs`

**Interfaces:**
- Produces: `buildAgentStackFiles({ domain, siteName, description, siteType, mcpUrl, includeMcp, includeA2a, includeLlmsInArd, allowTraining, hostPlatform })` returning `{ ok: true, domain, files }` or `{ ok: false, code: "INVALID_DOMAIN", message }`; `createZipBytes(files, nowDate)` writing valid DOS `modTime` and `modDate` into local and central headers.

- [ ] **Step 1:** Add failing tests in `test/engine.test.mjs` for items #5, #6, #19, #27.
- [ ] **Step 2:** Run `npm test` — confirm new assertions FAIL.
- [ ] **Step 3:** Implement fixes in `src/engine/bundle.js`.
- [ ] **Step 4:** Run `npm test` — confirm PASS.
- [ ] **Step 5:** Commit `fix(bundle): explicit domain validation, opt-in MCP/A2A/llms ARD entries, and DOS ZIP timestamps`.

---

### Task 5: Static Site SEO, Zero Inline Styles, A11y, OG Image & Self-ARD (Items #5-UI, #17, #21, #23, #24, #25, #26, #28)
**Files:**
- Modify: `scripts/build-site.mjs`, `static/style.css`, `static/ui.js`
- Create: `static/og.png` (1200×630 dark editorial social card)
- Test: `test/worker.test.mjs`

**Interfaces:**
- Produces: `dist/tools.json` + self `dist/.well-known/ard.json` advertising both `agenticresources.dev` tools (`application/json`, Lighthouse 1.0) and `agenticweb.wiki`; `dist/assets/og.png`; zero `style="..."` in `dist/**/*.html`; `role="status" aria-live="polite"` + `<noscript>`; clean `404.html` (no `canonical`, no `SoftwareApplication` JSON-LD, `noindex`); titles <= 60 chars, descriptions <= 155 chars, `og:image` + `twitter:card`; synced `#b-mcp` URL on `#b-domain` edit; accurate "Six tools" hero & robots Content-Signal label.

- [ ] **Step 1:** Add failing build-artifact tests in `test/worker.test.mjs` for items #17, #21, #23, #24, #25, #26, #28.
- [ ] **Step 2:** Run `npm run build && npm test` — confirm new assertions FAIL.
- [ ] **Step 3:** Generate `static/og.png`, update `static/style.css`, `static/ui.js`, and `scripts/build-site.mjs`.
- [ ] **Step 4:** Run `npm run build && npm test` — confirm PASS.
- [ ] **Step 5:** Commit `fix(ui,seo): zero inline styles, og:image/meta lengths, a11y live regions, self-ARD tools.json, clean 404`.

---

### Task 6: Worker 301 Redirects, Real 404 on `/404`, and Unit Tests (Item #22)
**Files:**
- Modify: `src/worker.ts`
- Test: `test/worker.test.mjs`

**Interfaces:**
- Produces: `src/worker.ts` returning `301` for `/lighthouse-agentic-browsing`, `/robots-ai`, `/mcp-oauth`, `/agents-md`, `/ard`, and `*/index.html` (never `307`); returning HTTP `404` for `/404` and `/404.html`; serving `/tools.json` as `application/json; charset=utf-8` + CORS; unit-tested directly against a mock `ASSETS` fetcher.

- [ ] **Step 1:** Add failing Worker routing tests in `test/worker.test.mjs` for item #22 (`301` on `/ard` & `/index.html`, `404` on `/404` & `/404.html`, `301` on `http://`).
- [ ] **Step 2:** Run `npm test` — confirm new assertions FAIL.
- [ ] **Step 3:** Update `src/worker.ts` and verify `npx tsc --noEmit`.
- [ ] **Step 4:** Run `npm run build && npm test && npx tsc --noEmit` — confirm ALL PASS.
- [ ] **Step 5:** Commit `fix(worker): enforce 301 trailing-slash/index redirects and real 404 on /404`.
