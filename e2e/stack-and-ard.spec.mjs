import { test, expect } from "@playwright/test";
import { attachCleanPageMonitors } from "./helpers.mjs";

/** Read a summary-strip metric value by its label text. */
async function metricVal(container, label) {
  const metrics = container.locator(".metric");
  const n = await metrics.count();
  for (let i = 0; i < n; i++) {
    const lbl = (await metrics.nth(i).locator(".lbl").textContent())?.trim() ?? "";
    if (lbl === label) {
      return (await metrics.nth(i).locator(".val").textContent())?.trim() ?? "";
    }
  }
  throw new Error(`Metric not found: ${label}`);
}

/** All preview tab button labels in the Stack ZIP builder. */
async function bundleTabLabels(page) {
  return page.locator("#b-tabs .tab-btn").allTextContents();
}

async function openHomeBundle(page) {
  const monitor = await attachCleanPageMonitors(page);
  await page.goto("/");
  await expect(page.locator("#tool-bundle")).toBeVisible();
  return monitor;
}

async function openArdTool(page) {
  const monitor = await attachCleanPageMonitors(page);
  await page.goto("/ard/");
  await expect(page.locator("#tool-ard")).toBeVisible();
  return monitor;
}

function ardEntry(overrides = {}) {
  return {
    "@context": "https://agenticresourcediscovery.org/context/v1",
    identifier: "urn:air:example.com:res",
    displayName: "Resource",
    type: "application/ai-registry",
    url: "https://example.com/res",
    representativeQueries: ["What is this resource?", "How can an agent use it?"],
    updatedAt: "2025-06-01T12:00:00Z",
    ...overrides,
  };
}

function minimalArdManifest(entries) {
  return JSON.stringify(
    {
      specVersion: "1.0",
      host: { displayName: "Publisher", identifier: "did:web:example.com" },
      entries,
    },
    null,
    2
  );
}

test.describe("Homepage (/) Stack ZIP Builder", () => {
  test("typing domain acme.dev auto-syncs MCP URL and updates preview tabs", async ({ page }) => {
    const monitor = await openHomeBundle(page);

    await page.locator("#b-domain").fill("acme.dev");
    await expect(page.locator("#b-mcp")).toHaveValue("https://acme.dev/mcp");

    const tabs = await bundleTabLabels(page);
    expect(tabs).toContain(".well-known/ard.json");
    expect(tabs).toContain(".well-known/mcp/server-card.json");
    await expect(page.locator("#b-preview")).not.toHaveText(/^[\s]*$/);

    monitor.assertClean();
  });

  test("docs and commerce site types keep ARD tabs and omit MCP card", async ({ page }) => {
    const monitor = await openHomeBundle(page);

    await page.locator("#b-domain").fill("acme.dev");

    for (const siteType of ["docs", "commerce"]) {
      await page.locator("#b-type").selectOption(siteType);
      await expect(page.locator("#b-inc-mcp")).not.toBeChecked();

      const tabs = await bundleTabLabels(page);
      expect(tabs, `site type ${siteType}`).toContain(".well-known/ard.json");
      expect(tabs, `site type ${siteType}`).toContain(".well-known/ai-catalog.json");
      expect(tabs, `site type ${siteType}`).not.toContain(".well-known/mcp/server-card.json");
    }

    monitor.assertClean();
  });

  test("invalid domain shows INVALID_DOMAIN and disables download", async ({ page }) => {
    const monitor = await openHomeBundle(page);

    await page.locator("#b-domain").fill("not a domain!!");
    await expect(page.locator("#b-error")).toContainText("INVALID_DOMAIN");
    await expect(page.locator("#b-download")).toBeDisabled();

    monitor.assertClean();
  });

  test("insecure MCP URL shows INVALID_MCP_URL and disables download", async ({ page }) => {
    const monitor = await openHomeBundle(page);

    await page.locator("#b-domain").fill("acme.dev");
    await page.locator("#b-inc-mcp").check();
    await page.locator("#b-mcp").fill("http://bad.example/mcp");

    await expect(page.locator("#b-error")).toContainText("INVALID_MCP_URL");
    await expect(page.locator("#b-download")).toBeDisabled();

    monitor.assertClean();
  });

  test("multi-line description collapses injected heading in llms.txt blockquote", async ({ page }) => {
    const monitor = await openHomeBundle(page);

    await page.locator("#b-domain").fill("acme.dev");
    await page.locator("#b-type").selectOption("docs");
    await page.locator("#b-desc").focus();
    await page.locator("#b-desc").evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, "Line 1\n## Injected\nLine 2");

    // Clicking a preview tab directly while the text input still has focus must not be swallowed by blur->change
    const llmsTab = page.locator("#b-tabs button.tab-btn").filter({ hasText: /^llms\.txt$/ });
    await expect(llmsTab).toBeVisible();
    await llmsTab.click();
    await expect(llmsTab).toHaveClass(/active/);

    const preview = await page.locator("#b-preview").textContent();
    expect(preview).toMatch(/^> Line 1.*Injected.*Line 2$/m);
    expect(preview).not.toMatch(/^## Injected/m);
    expect(preview).not.toMatch(/\n## Injected/);

    monitor.assertClean();
  });

  test("download produces a real ZIP with PK header and non-zero DOS date", async ({ page }) => {
    const monitor = await openHomeBundle(page);

    await page.locator("#b-domain").fill("acme.dev");
    await expect(page.locator("#b-download")).toBeEnabled();

    const downloadPromise = page.waitForEvent("download");
    await page.locator("#b-download").click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/acme\.dev-agentic-stack\.zip$/);

    const path = await download.path();
    const fs = await import("node:fs");
    const buf = fs.readFileSync(path);

    expect(buf.length).toBeGreaterThan(30);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
    expect(buf[12]).not.toBe(0);
    expect(buf[13]).not.toBe(0);

    monitor.assertClean();
  });
});

test.describe("/ard/ ARD v0.91 Validator & Migrator", () => {
  test("legacy sample fails validation and migrates preserving custom fields", async ({ page }) => {
    const monitor = await openArdTool(page);

    const out = page.locator("#ard-output");
    await expect(out).toContainText("FAIL");
    expect(await metricVal(out, "Lighthouse ard-schema")).toBe("0");

    const migratedRaw = await page.locator("#ard-mig-out").textContent();
    const migrated = JSON.parse(migratedRaw);

    expect(migrated.host.contact).toBe("ops@acme.example");
    const entry = migrated.entries.find((e) => e.customOwner === "platform-team");
    expect(entry).toBeTruthy();
    expect(entry.customOwner).toBe("platform-team");

    monitor.assertClean();
  });

  test("BOM-prefixed JSON fails validate but migrates cleanly", async ({ page }) => {
    const monitor = await openArdTool(page);

    const bomManifest = `\uFEFF${minimalArdManifest([ardEntry()])}`;
    await page.locator("#ard-input").fill(bomManifest);

    await page.locator("#ard-run").click();
    await expect(page.locator("#ard-output")).toContainText("UTF8_BOM_DETECTED");

    await page.locator("#ard-migrate").click();
    const migratedRaw = await page.locator("#ard-mig-out").textContent();
    expect(migratedRaw.charCodeAt(0)).not.toBe(0xfeff);

    const migrated = JSON.parse(migratedRaw);
    expect(migrated.entries).toHaveLength(1);
    expect(migrated.entries[0].identifier).toBe("urn:air:example.com:res");

    monitor.assertClean();
  });

  test("string capabilities scores 0; text/html entry scores 0.9", async ({ page }) => {
    const monitor = await openArdTool(page);

    const badCaps = minimalArdManifest([ardEntry({ capabilities: "read-only" })]);
    await page.locator("#ard-input").fill(badCaps);
    await page.locator("#ard-run").click();

    await expect(page.locator("#ard-output")).toContainText("INVALID_CAPABILITIES_TYPE");
    await expect(page.locator("#ard-output")).toContainText("FAIL");
    expect(await metricVal(page.locator("#ard-output"), "Lighthouse ard-schema")).toBe("0");

    const htmlEntry = minimalArdManifest([ardEntry({ type: "text/html" })]);
    await page.locator("#ard-input").fill(htmlEntry);
    await page.locator("#ard-run").click();

    await expect(page.locator("#ard-output")).toContainText("NON_STANDARD_MEDIA_TYPE");
    await expect(page.locator("#ard-output")).toContainText("PASS");
    expect(await metricVal(page.locator("#ard-output"), "Lighthouse ard-schema")).toBe("0.9");

    monitor.assertClean();
  });

  test("uploading JSON via #ard-file runs validation automatically", async ({ page }) => {
    const monitor = await openArdTool(page);

    const uploadJson = minimalArdManifest([
      ardEntry({ identifier: "urn:air:upload.test:file", displayName: "Uploaded" }),
    ]);
    await page.locator("#ard-file").setInputFiles({
      name: "manifest.json",
      mimeType: "application/json",
      buffer: Buffer.from(uploadJson, "utf-8"),
    });

    await expect(page.locator("#ard-input")).toHaveValue(uploadJson);
    await expect(page.locator("#ard-output")).toContainText("PASS");
    await expect.poll(async () => metricVal(page.locator("#ard-output"), "Entries")).toBe("1");
    await expect(page.locator("#ard-input")).toHaveValue(/urn:air:upload\.test:file/);

    monitor.assertClean();
  });
});