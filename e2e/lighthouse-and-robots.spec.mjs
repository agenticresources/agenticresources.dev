import { test, expect } from "@playwright/test";
import { attachCleanPageMonitors } from "./helpers.mjs";

/** Return the `.val` cell for a summary-strip metric label inside a container. */
function metricValue(container, label) {
  return container.locator(`.metric:has(.lbl:text-is("${label}")) .val`);
}

/** Row in #rb-output / #lh-output results table for a given audit or bot token. */
function resultRow(output, tokenOrId) {
  return output.locator(`table.res-table tbody tr:has(code:text-is("${tokenOrId}"))`);
}

const CUSTOM_LIGHTHOUSE_JSON = {
  lighthouseVersion: "13.7.0",
  finalDisplayedUrl: "https://example.com/",
  audits: {
    "agent-accessibility-tree": { score: 1, scoreDisplayMode: "numeric", title: "Agent Accessibility Tree" },
    "cumulative-layout-shift": { score: null, scoreDisplayMode: "notApplicable" },
    "webmcp-form-coverage": { score: null, scoreDisplayMode: "notApplicable" },
    "webmcp-schema-validity": { score: null, scoreDisplayMode: "notApplicable" },
    "webmcp-registered-tools": { score: null, scoreDisplayMode: "informative", displayValue: "0 tools" },
    "llms-txt": {
      score: 0,
      scoreDisplayMode: "binary",
      displayValue: "Fetched 14290 bytes",
      details: {
        type: "table",
        items: [{ message: "llms.txt is present but missing required H1 heading and Markdown links." }],
      },
    },
    "ard-schema": {
      score: null,
      scoreDisplayMode: "error",
      errorMessage: "Could not gather ARD manifest (probe timeout)",
    },
    "robots-txt": { score: 1, scoreDisplayMode: "binary" },
  },
};

test.describe("Lighthouse Agentic Browsing (/lighthouse-agentic-browsing/)", () => {
  test.beforeEach(async ({ page }) => {
    const monitor = await attachCleanPageMonitors(page);
    page._cleanMonitor = monitor;
    await page.goto("/lighthouse-agentic-browsing/");
    await expect(page.locator("#tool-lighthouse")).toBeVisible();
  });

  test.afterEach(async ({ page }) => {
    page._cleanMonitor?.assertClean();
  });

  test("default failing SPA sample shows ratio, version, and critical traps", async ({ page }) => {
    const out = page.locator("#lh-output");
    await expect(metricValue(out, "Agentic Browsing Ratio")).toHaveText("2/4");
    await expect(metricValue(out, "Lighthouse Version")).toHaveText("13.7.0");
    await expect(out.locator(".finding.error strong", { hasText: "SPA_SOFT_404_TRAP" })).toHaveCount(2);
    await expect(
      out.locator(".finding.error strong", { hasText: "LIGHTHOUSE_PRE_13_7_AGENTMAP_BUG" })
    ).toHaveCount(1);
  });

  test("custom JSON upload: error audit, 1/2 ratio, no WAF false positive", async ({ page }) => {
    const out = page.locator("#lh-output");
    await page.locator("#lh-file").setInputFiles({
      name: "custom-lhr.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(CUSTOM_LIGHTHOUSE_JSON)),
    });
    await expect(metricValue(out, "Agentic Browsing Ratio")).toHaveText("1/2");
    await expect(out.locator(".finding.error strong", { hasText: "WAF_429_BLOCK" })).toHaveCount(0);
    await expect(resultRow(out, "ard-schema").locator("span.pill")).toHaveText("ERROR");
    await expect(page.locator("#lh-input")).toHaveValue(/Fetched 14290 bytes/);
  });

  test("host recipe selector updates #lh-recipe-code (nginx + vercel checks)", async ({ page }) => {
    const hostSel = page.locator("#lh-host");
    const recipe = page.locator("#lh-recipe-code");

    const hosts = [
      "cloudflare-pages",
      "vercel",
      "nextjs",
      "netlify",
      "nginx",
      "wordpress",
    ];

    for (const value of hosts) {
      await hostSel.selectOption(value);
      await expect(recipe).not.toBeEmpty();
      const snippet = await recipe.textContent();
      expect(snippet.length).toBeGreaterThan(40);
      if (value === "vercel") {
        const parsed = JSON.parse(snippet);
        expect(JSON.stringify(parsed)).toContain("filesystem");
      }
    }

    await hostSel.selectOption("nginx");
    const nginxSnippet = await recipe.textContent();
    expect(nginxSnippet).toMatch(/types\s*\{\s*\}/);
    expect(nginxSnippet).not.toMatch(/types\s*\{\s*\}\s*;/);
    const prefixBlock = nginxSnippet.match(/location \^~ \/\.well-known\/ \{([\s\S]*?)\n\}/);
    expect(prefixBlock, "expected top-level location ^~ /.well-known/ block").not.toBeNull();
    expect(prefixBlock[1]).not.toMatch(/location/);

    await hostSel.selectOption("vercel");
    const vercelSnippet = await recipe.textContent();
    expect(() => JSON.parse(vercelSnippet)).not.toThrow();
    expect(JSON.parse(vercelSnippet).routes.some((r) => r.handle === "filesystem")).toBe(true);
  });
});

test.describe("AI robots.txt simulator (/robots-ai/)", () => {
  test.beforeEach(async ({ page }) => {
    const monitor = await attachCleanPageMonitors(page);
    page._cleanMonitor = monitor;
    await page.goto("/robots-ai/");
    await expect(page.locator("#tool-robots")).toBeVisible();
  });

  test.afterEach(async ({ page }) => {
    page._cleanMonitor?.assertClean();
  });

  test("default Cloudflare trap sample warns and blocks PerplexityBot", async ({ page }) => {
    const out = page.locator("#rb-output");
    await expect(out.locator(".finding.warn strong", { hasText: "CLOUDFLARE_MANAGED_ROBOTS" })).toHaveCount(1);
    await expect(resultRow(out, "PerplexityBot").locator("span.pill")).toHaveText("BLOCK");
  });

  test('User-agent "Claude" does not block Claude sibling bots', async ({ page }) => {
    const robots = "User-agent: Claude\nDisallow: /\n\nUser-agent: *\nAllow: /";
    await page.locator("#rb-input").fill(robots);
    await page.locator("#rb-run").click();
    const out = page.locator("#rb-output");
    for (const bot of ["ClaudeBot", "Claude-User", "Claude-SearchBot"]) {
      await expect(resultRow(out, bot).locator("span.pill")).toHaveText("ALLOW");
    }
  });

  test("full URL path with Unicode café vs percent-encoded Disallow blocks Googlebot", async ({ page }) => {
    await page.locator("#rb-input").fill("User-agent: *\nDisallow: /caf%C3%A9");
    await page.locator("#rb-path").fill("https://example.com/café");
    await page.locator("#rb-run").click();
    await expect(resultRow(page.locator("#rb-output"), "Googlebot").locator("span.pill")).toHaveText("BLOCK");
  });

  test("ReDoS-style wildcard pattern on long path finishes under 2s", async ({ page }) => {
    const pattern = "User-agent: *\nDisallow: /" + "a*".repeat(25) + "b";
    const longPath = "/" + "a".repeat(299) + "b";
    await page.locator("#rb-input").fill(pattern);
    await page.locator("#rb-path").fill(longPath);
    const start = Date.now();
    await page.locator("#rb-run").click();
    await expect(page.locator("#rb-output table.res-table")).toBeVisible();
    expect(Date.now() - start).toBeLessThan(2000);
  });

  test("generator toggles, domain sanitization, and Test Generated Below", async ({ page }) => {
    const genOut = page.locator("#rb-gen-out");
    const domain = page.locator("#rb-gen-domain");

    await domain.fill("https://acme.dev");
    await expect(genOut).toContainText("Agentmap: https://acme.dev/.well-known/ard.json");

    // Newline injection attempt on <input type="text"> is stripped/rejected and never outputs injected directives
    await domain.evaluate((el) => {
      el.value = "https://acme.dev\nDisallow: /evil";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(genOut).not.toContainText("Disallow: /evil");

    // Full URL with scheme + path sanitizes cleanly to bare host
    await domain.fill("https://acme.dev/docs/api?x=1");
    await expect(genOut).toContainText("Agentmap: https://acme.dev/.well-known/ard.json");
    await expect(genOut).not.toContainText("https://https://");

    await page.locator("#rb-gen-train").check();
    await expect(genOut).toContainText("Model Training Crawlers (Allowed)");

    await page.locator("#rb-gen-signal").uncheck();
    await expect(genOut).not.toContainText("Content-Signal:");

    await page.locator("#rb-gen-agentmap").uncheck();
    await expect(genOut).not.toContainText("Agentmap:");

    await page.locator("#rb-gen-signal").check();
    await page.locator("#rb-gen-agentmap").check();
    await page.locator("#rb-gen-train").uncheck();
    await expect(genOut).toContainText("Content-Signal:");
    await expect(genOut).toContainText("Agentmap: https://acme.dev/.well-known/ard.json");
    await expect(genOut).toContainText("Model Training Crawlers (Blocked)");

    const generated = await genOut.textContent();
    await page.locator("#rb-use-gen").click();
    await expect(page.locator("#rb-input")).toHaveValue(generated);
    await expect(page.locator("#rb-output table.res-table")).toBeVisible();
    const summary = page.locator("#rb-output");
    const allowed = Number(await metricValue(summary, "Allowed Bots").textContent());
    const blocked = Number(await metricValue(summary, "Blocked Bots").textContent());
    expect(allowed + blocked).toBe(24);
  });
});