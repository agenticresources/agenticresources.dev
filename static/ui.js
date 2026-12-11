/**
 * Browser-local UI controller for agenticresources.dev Wave 1 Workbench.
 * STRICT SECURITY INVARIANT: All dynamic rendering uses document.createElement + textContent exclusively.
 */

import { analyzeLighthouseReport, SAMPLE_BROKEN_LIGHTHOUSE, SOFT_404_RECIPES } from "./engine/lighthouse.js";
import { generateRobotsTxt, SAMPLE_BROKEN_ROBOTS, simulateRobots } from "./engine/robots.js";
import { generateRfc9728Template, SAMPLE_BROKEN_MCP_OAUTH, SAMPLE_CLEAN_MCP_OAUTH, validateMcpOAuth } from "./engine/mcp-oauth.js";
import { convertInstructionFormat, lintAgentInstructions, SAMPLE_BLOATED_AGENTS_MD } from "./engine/agents-md.js";
import { migrateAiCatalogToArd, SAMPLE_LEGACY_AI_CATALOG, validateArdManifest } from "./engine/ard.js";
import { buildAgentStackFiles, createZipBytes } from "./engine/bundle.js";
import { registerWebMcpTools } from "./engine/webmcp.js";

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, String(v));
  }
  for (const c of children) {
    if (typeof c === "string") node.appendChild(document.createTextNode(c));
    else if (c) node.appendChild(c);
  }
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function copyText(text, btn) {
  if (!navigator.clipboard) return;
  navigator.clipboard.writeText(text).then(() => {
    if (!btn) return;
    const orig = btn.textContent;
    btn.textContent = "Copied";
    setTimeout(() => { btn.textContent = orig; }, 1400);
  }).catch(() => {});
}

function metricCard(val, lbl) {
  return el("div", { class: "metric" }, [
    el("div", { class: "val", text: String(val) }),
    el("div", { class: "lbl", text: lbl }),
  ]);
}

function findingCard(severity, code, path, message) {
  const head = [el("strong", { text: code })];
  if (path) head.push(el("code", { text: path }));
  return el("div", { class: `finding ${severity}` }, [
    el("div", { class: "finding-head" }, head),
    el("p", { class: "finding-body", text: message }),
  ]);
}

function wireFileDrop(dropEl, inputEl, textareaEl, onLoad) {
  if (!dropEl || !inputEl) return;
  const readFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      textareaEl.value = String(reader.result || "");
      onLoad();
    };
    reader.readAsText(file);
  };
  inputEl.addEventListener("change", () => readFile(inputEl.files[0]));
  dropEl.addEventListener("dragover", (e) => { e.preventDefault(); dropEl.classList.add("dragover"); });
  dropEl.addEventListener("dragleave", () => dropEl.classList.remove("dragover"));
  dropEl.addEventListener("drop", (e) => {
    e.preventDefault();
    dropEl.classList.remove("dragover");
    if (e.dataTransfer && e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
  });
}

// ============================================================
// 1. Homepage: All-in-One .well-known Stack ZIP Builder
// ============================================================
function initBundleBuilder() {
  const root = document.getElementById("tool-bundle");
  if (!root) return;
  const domIn = document.getElementById("b-domain");
  const nameIn = document.getElementById("b-name");
  const descIn = document.getElementById("b-desc");
  const typeIn = document.getElementById("b-type");
  const mcpIn = document.getElementById("b-mcp");
  const incMcpIn = document.getElementById("b-inc-mcp");
  const incA2aIn = document.getElementById("b-inc-a2a");
  const incLlmsIn = document.getElementById("b-inc-llms-ard");
  const hostIn = document.getElementById("b-host");
  const trainIn = document.getElementById("b-train");
  const errEl = document.getElementById("b-error");
  const tabsEl = document.getElementById("b-tabs");
  const preEl = document.getElementById("b-preview");
  const dlBtn = document.getElementById("b-download");
  const copyBtn = document.getElementById("b-copy");

  let activeIdx = 0;
  let currentBundle = null;
  let mcpUserEdited = false;

  mcpIn.addEventListener("input", () => { mcpUserEdited = mcpIn.value.trim().length > 0; });
  domIn.addEventListener("input", () => {
    if (!mcpUserEdited) {
      const cleaned = domIn.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");
      mcpIn.value = cleaned ? `https://${cleaned}/mcp` : "";
    }
  });
  typeIn.addEventListener("change", () => {
    const isSaas = typeIn.value === "saas";
    incMcpIn.checked = isSaas;
    incLlmsIn.checked = !isSaas && !incA2aIn.checked;
  });

  function render() {
    currentBundle = buildAgentStackFiles({
      domain: domIn.value,
      siteName: nameIn.value,
      description: descIn.value,
      siteType: typeIn.value,
      mcpUrl: mcpIn.value,
      includeMcp: incMcpIn.checked,
      includeA2a: incA2aIn.checked,
      includeLlmsInArd: incLlmsIn.checked,
      hostPlatform: hostIn.value,
      allowTraining: trainIn.checked,
    });
    clear(errEl);
    clear(tabsEl);
    if (!currentBundle.ok) {
      errEl.appendChild(findingCard("error", currentBundle.code, "domain", currentBundle.message));
      preEl.textContent = "";
      dlBtn.disabled = true;
      copyBtn.disabled = true;
      return;
    }
    dlBtn.disabled = false;
    copyBtn.disabled = false;
    if (activeIdx >= currentBundle.files.length) activeIdx = 0;
    currentBundle.files.forEach((f, idx) => {
      const btn = el("button", {
        type: "button",
        class: `tab-btn${idx === activeIdx ? " active" : ""}`,
        text: f.path,
        onclick: () => { activeIdx = idx; render(); },
      });
      tabsEl.appendChild(btn);
    });
    preEl.textContent = currentBundle.files[activeIdx].content;
  }

  [domIn, nameIn, descIn, mcpIn].forEach((n) => n.addEventListener("input", render));
  [typeIn, hostIn, incMcpIn, incA2aIn, incLlmsIn, trainIn].forEach((n) => n.addEventListener("change", render));

  copyBtn.addEventListener("click", () => {
    if (currentBundle && currentBundle.ok) copyText(currentBundle.files[activeIdx].content, copyBtn);
  });

  dlBtn.addEventListener("click", () => {
    if (!currentBundle || !currentBundle.ok) return;
    const zipBytes = createZipBytes(currentBundle.files);
    const blob = new Blob([zipBytes], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: `${currentBundle.domain}-agentic-stack.zip` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  render();
}

// ============================================================
// 2. Lighthouse 13.7 Agentic Browsing Fixer & Soft-404 Recipes
// ============================================================
function initLighthouseTool() {
  const root = document.getElementById("tool-lighthouse");
  if (!root) return;
  const ta = document.getElementById("lh-input");
  const out = document.getElementById("lh-output");
  const hostSel = document.getElementById("lh-host");
  const recipeTitle = document.getElementById("lh-recipe-title");
  const recipeSummary = document.getElementById("lh-recipe-summary");
  const recipePre = document.getElementById("lh-recipe-code");
  const recipeCopy = document.getElementById("lh-recipe-copy");

  function renderRecipe() {
    const r = SOFT_404_RECIPES[hostSel.value] || SOFT_404_RECIPES["cloudflare-pages"];
    recipeTitle.textContent = `${r.label} — ${r.filename}`;
    recipeSummary.textContent = r.summary;
    recipePre.textContent = r.snippet;
  }
  hostSel.addEventListener("change", renderRecipe);
  recipeCopy.addEventListener("click", () => copyText(recipePre.textContent, recipeCopy));
  renderRecipe();

  function run() {
    clear(out);
    if (!ta.value.trim()) {
      out.appendChild(el("p", { class: "small", text: "Drop a Lighthouse JSON export or load the sample failing report above." }));
      return;
    }
    const res = analyzeLighthouseReport(ta.value);
    if (!res.ok) {
      out.appendChild(findingCard("error", res.code, "$", res.message));
      return;
    }

    const strip = el("div", { class: "summary-strip" }, [
      metricCard(res.ratio, "Agentic Browsing Ratio"),
      metricCard(res.lighthouseVersion, "Lighthouse Version"),
      metricCard(res.traps.length, "Critical Traps"),
    ]);
    out.appendChild(strip);

    for (const t of res.traps) {
      out.appendChild(findingCard("error", t.code, t.audit, t.message));
    }

    const tbl = el("table", { class: "res-table" }, [
      el("thead", {}, [
        el("tr", {}, [
          el("th", { text: "Audit" }),
          el("th", { text: "Status" }),
          el("th", { text: "Actionable Fix" }),
        ]),
      ]),
    ]);
    const tbody = el("tbody");
    for (const a of res.audits) {
      const badgeClass = a.status === "pass" ? "ok" : (a.status === "fail" ? "bad" : (a.status === "pass_warn" ? "warn" : ""));
      const badgeLabel = a.status === "pass" ? "PASS" : a.status === "pass_warn" ? "PASS (0.9 WARN)" : a.status === "fail" ? "FAIL" : a.status.replace(/_/g, " ").toUpperCase();
      tbody.appendChild(el("tr", {}, [
        el("td", {}, [el("strong", { text: a.title }), el("br"), el("code", { text: a.id })]),
        el("td", {}, [el("span", { class: `pill ${badgeClass}`, text: badgeLabel })]),
        el("td", { text: a.diagnosis }),
      ]));
    }
    tbl.appendChild(tbody);
    out.appendChild(tbl);
  }

  document.getElementById("lh-run").addEventListener("click", run);
  document.getElementById("lh-sample").addEventListener("click", () => { ta.value = SAMPLE_BROKEN_LIGHTHOUSE; run(); });
  wireFileDrop(document.getElementById("lh-drop"), document.getElementById("lh-file"), ta, run);
  ta.value = SAMPLE_BROKEN_LIGHTHOUSE;
  run();
}

// ============================================================
// 3. AI Bot robots.txt Simulator & Builder
// ============================================================
function initRobotsTool() {
  const root = document.getElementById("tool-robots");
  if (!root) return;
  const ta = document.getElementById("rb-input");
  const pathIn = document.getElementById("rb-path");
  const out = document.getElementById("rb-output");
  const genDom = document.getElementById("rb-gen-domain");
  const genSearch = document.getElementById("rb-gen-search");
  const genLive = document.getElementById("rb-gen-live");
  const genTrain = document.getElementById("rb-gen-train");
  const genSignal = document.getElementById("rb-gen-signal");
  const genAgentmap = document.getElementById("rb-gen-agentmap");
  const genPre = document.getElementById("rb-gen-out");
  const genCopy = document.getElementById("rb-gen-copy");

  function runSim() {
    clear(out);
    const res = simulateRobots(ta.value, pathIn.value || "/");
    if (!res.ok) {
      out.appendChild(findingCard("error", res.code, "$", res.message));
      return;
    }
    out.appendChild(el("div", { class: "summary-strip" }, [
      metricCard(res.summary.allowed, "Allowed Bots"),
      metricCard(res.summary.blocked, "Blocked Bots"),
      metricCard(res.agentmaps.length, "Agentmap Directives"),
      metricCard(res.contentSignals.length, "Content-Signal Rules"),
    ]));
    for (const w of res.warnings) {
      out.appendChild(findingCard("warn", w.code, w.line ? `L${w.line}` : "robots.txt", w.message));
    }

    const tbl = el("table", { class: "res-table" }, [
      el("thead", {}, [
        el("tr", {}, [
          el("th", { text: "Bot Token" }),
          el("th", { text: "Role" }),
          el("th", { text: "Verdict" }),
          el("th", { text: "Matched Group & Rule" }),
        ]),
      ]),
    ]);
    const tbody = el("tbody");
    for (const r of res.results) {
      tbody.appendChild(el("tr", {}, [
        el("td", {}, [el("code", { text: r.token }), el("div", { class: "small", text: r.org })]),
        el("td", { text: r.role.replace("_", " ") }),
        el("td", {}, [el("span", { class: `pill ${r.allowed ? "ok" : "bad"}`, text: r.allowed ? "ALLOW" : "BLOCK" })]),
        el("td", { text: `${r.matchedAgent} → ${r.matchedRule}` }),
      ]));
    }
    tbl.appendChild(tbody);
    out.appendChild(tbl);
  }

  function runGen() {
    genPre.textContent = generateRobotsTxt({
      domain: genDom.value.trim() || "example.com",
      allowSearch: genSearch.checked,
      allowLiveFetch: genLive.checked,
      allowTraining: genTrain.checked,
      includeContentSignal: genSignal.checked,
      includeAgentmap: genAgentmap.checked,
      includeSitemap: true,
    });
  }

  document.getElementById("rb-run").addEventListener("click", runSim);
  document.getElementById("rb-sample").addEventListener("click", () => { ta.value = SAMPLE_BROKEN_ROBOTS; runSim(); });
  document.getElementById("rb-use-gen").addEventListener("click", () => { ta.value = genPre.textContent; runSim(); });
  genDom.addEventListener("input", runGen);
  [genSearch, genLive, genTrain, genSignal, genAgentmap].forEach((n) => n.addEventListener("change", runGen));
  genCopy.addEventListener("click", () => copyText(genPre.textContent, genCopy));
  ta.value = SAMPLE_BROKEN_ROBOTS;
  runSim();
  runGen();
}

// ============================================================
// 4. MCP OAuth / RFC 9728 / CIMD Debugger
// ============================================================
function initMcpOAuthTool() {
  const root = document.getElementById("tool-mcp-oauth");
  if (!root) return;
  const ta = document.getElementById("mo-input");
  const modeSel = document.getElementById("mo-mode");
  const out = document.getElementById("mo-output");
  const gDom = document.getElementById("mo-gen-domain");
  const gPath = document.getElementById("mo-gen-path");
  const gIss = document.getElementById("mo-gen-issuer");
  const gJson = document.getElementById("mo-gen-json");
  const gHdr = document.getElementById("mo-gen-hdr");
  const gStepUp = document.getElementById("mo-gen-stepup");
  const gPathLbl = document.getElementById("mo-gen-path-label");

  function run() {
    clear(out);
    const res = validateMcpOAuth(ta.value, modeSel.value);
    out.appendChild(el("div", { class: "summary-strip" }, [
      metricCard(res.ok ? "PASS" : "FAIL", "Verdict"),
      metricCard(res.detectedType || "unknown", "Detected Format"),
      metricCard((res.errors || []).length, "Errors"),
      metricCard((res.warnings || []).length, "Warnings"),
    ]));
    if (res.ok && (!res.warnings || res.warnings.length === 0)) {
      out.appendChild(findingCard("ok", "VALID_MCP_OAUTH", "$", "Passes MCP OAuth 2.1 / RFC 9728 / CIMD pre-flight checks."));
    }
    for (const e of res.errors || []) out.appendChild(findingCard("error", e.code, e.path, e.message));
    for (const w of res.warnings || []) out.appendChild(findingCard("warn", w.code, w.path, w.message));
    for (const i of res.info || []) out.appendChild(findingCard("ok", "DEPLOY_NOTE", "path", i));
  }

  function runGen() {
    const tpl = generateRfc9728Template({
      domain: gDom.value.trim() || "mcp.example.com",
      mcpPath: gPath.value.trim() || "/mcp",
      issuer: gIss.value.trim() || "https://auth.example.com",
    });
    gJson.textContent = tpl.resourceMetadataJson;
    gHdr.textContent = tpl.wwwAuthenticateHeader;
    if (gStepUp) gStepUp.textContent = tpl.stepUpHeader;
    if (gPathLbl) gPathLbl.textContent = tpl.resourceMetadataPath;
  }

  document.getElementById("mo-run").addEventListener("click", run);
  document.getElementById("mo-broken").addEventListener("click", () => { ta.value = SAMPLE_BROKEN_MCP_OAUTH; run(); });
  document.getElementById("mo-clean").addEventListener("click", () => { ta.value = SAMPLE_CLEAN_MCP_OAUTH; run(); });
  document.getElementById("mo-copy-json").addEventListener("click", (e) => copyText(gJson.textContent, e.currentTarget));
  [gDom, gPath, gIss].forEach((n) => n.addEventListener("input", runGen));
  ta.value = SAMPLE_BROKEN_MCP_OAUTH;
  run();
  runGen();
}

// ============================================================
// 5. AGENTS.md / CLAUDE.md / SKILL.md Bloat Linter & Converter
// ============================================================
function initAgentsMdTool() {
  const root = document.getElementById("tool-agents-md");
  if (!root) return;
  const ta = document.getElementById("am-input");
  const fmtSel = document.getElementById("am-format");
  const out = document.getElementById("am-output");
  const convTarget = document.getElementById("am-conv-target");
  const convName = document.getElementById("am-conv-name");
  const convPre = document.getElementById("am-conv-out");

  function run() {
    clear(out);
    const res = lintAgentInstructions(ta.value, fmtSel.value);
    if (!res.ok && res.code) {
      out.appendChild(findingCard("error", res.code, "$", res.message));
      return;
    }
    const m = res.metrics;
    out.appendChild(el("div", { class: "summary-strip" }, [
      metricCard(`~${m.tokens.toLocaleString()}`, "Est. Tokens / Turn"),
      metricCard(m.budgetGrade, "Budget Grade"),
      metricCard(m.lines, "Lines"),
      metricCard(m.offloadableCount, "Move to Hooks/Linters"),
    ]));
    if (res.errors.length === 0 && res.warnings.length === 0) {
      out.appendChild(findingCard("ok", "LEAN_AND_CLEAN", res.detectedFormat, "Lean instruction budget and zero hostile/path-traversal flags."));
    }
    for (const e of res.errors) out.appendChild(findingCard("error", e.code, e.line ? `L${e.line}` : res.detectedFormat, e.message));
    for (const w of res.warnings) out.appendChild(findingCard("warn", w.code, w.line ? `L${w.line}` : res.detectedFormat, w.message));
    for (const s of res.suggestions) out.appendChild(findingCard("ok", s.code, s.line ? `L${s.line}` : "tip", s.message));
    convPre.textContent = convertInstructionFormat(ta.value, convTarget.value, convName.value);
  }

  document.getElementById("am-run").addEventListener("click", run);
  document.getElementById("am-sample").addEventListener("click", () => { ta.value = SAMPLE_BLOATED_AGENTS_MD; run(); });
  document.getElementById("am-conv-copy").addEventListener("click", (e) => copyText(convPre.textContent, e.currentTarget));
  convName.addEventListener("input", run);
  [fmtSel, convTarget].forEach((n) => n.addEventListener("change", run));
  wireFileDrop(document.getElementById("am-drop"), document.getElementById("am-file"), ta, run);
  ta.value = SAMPLE_BLOATED_AGENTS_MD;
  run();
}

// ============================================================
// 6. ARD v0.91 Validator & ai-catalog.json -> ard.json Migrator
// ============================================================
function initArdTool() {
  const root = document.getElementById("tool-ard");
  if (!root) return;
  const ta = document.getElementById("ard-input");
  const out = document.getElementById("ard-output");
  const migDom = document.getElementById("ard-mig-domain");
  const migPre = document.getElementById("ard-mig-out");
  const migChanges = document.getElementById("ard-mig-changes");

  function runValidate() {
    clear(out);
    const res = validateArdManifest(ta.value);
    out.appendChild(el("div", { class: "summary-strip" }, [
      metricCard(res.ok ? "PASS" : "FAIL", "ARD v0.91 Conformance"),
      metricCard(String(res.lighthouseScore), "Lighthouse ard-schema"),
      metricCard(res.entryCount, "Entries"),
      metricCard(res.errors.length, "Errors"),
      metricCard(res.warnings.length, "Warnings"),
    ]));
    if (res.ok && res.warnings.length === 0) {
      out.appendChild(findingCard("ok", "ARD_V091_VALID", "$", "Valid ARD v0.91 manifest (Lighthouse score 1.0). Serve at /.well-known/ard.json with Content-Type: application/ard+json."));
    }
    for (const e of res.errors) out.appendChild(findingCard("error", e.code, e.path, e.message));
    for (const w of res.warnings) out.appendChild(findingCard("warn", w.code, w.path, w.message));
    for (const inf of res.infos || []) out.appendChild(findingCard("ok", inf.code, inf.path, inf.message));
  }

  function runMigrate() {
    clear(migChanges);
    const res = migrateAiCatalogToArd(ta.value, migDom.value.trim() || "example.com");
    if (!res.ok) {
      migPre.textContent = `Migration failed (${res.code}): ${res.message}`;
      return;
    }
    migPre.textContent = res.migratedJson;
    if (res.changes.length === 0) {
      migChanges.appendChild(findingCard("ok", "ALREADY_UP_TO_DATE", "ard.json", "No legacy ai-catalog.json changes needed."));
    } else {
      migChanges.appendChild(findingCard("ok", "MIGRATED_TO_ARD_V091", `${res.changes.length} updates`, res.changes.join(" · ")));
    }
    for (const mw of res.warnings || []) {
      migChanges.appendChild(findingCard("warn", "MIGRATION_SKIPPED_ITEM", "entries", mw));
    }
  }

  document.getElementById("ard-run").addEventListener("click", runValidate);
  document.getElementById("ard-migrate").addEventListener("click", runMigrate);
  document.getElementById("ard-sample").addEventListener("click", () => { ta.value = SAMPLE_LEGACY_AI_CATALOG; runValidate(); runMigrate(); });
  document.getElementById("ard-copy").addEventListener("click", (e) => copyText(migPre.textContent, e.currentTarget));
  wireFileDrop(document.getElementById("ard-drop"), document.getElementById("ard-file"), ta, runValidate);
  ta.value = SAMPLE_LEGACY_AI_CATALOG;
  runValidate();
  runMigrate();
}

// Copy buttons for static curl commands
document.querySelectorAll("[data-copy-target]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = document.getElementById(btn.getAttribute("data-copy-target"));
    if (target) copyText(target.textContent, btn);
  });
});

initBundleBuilder();
initLighthouseTool();
initRobotsTool();
initMcpOAuthTool();
initAgentsMdTool();
initArdTool();
registerWebMcpTools();
