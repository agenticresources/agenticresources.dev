import { test, expect } from "@playwright/test";
import { attachCleanPageMonitors } from "./helpers.mjs";

const TOOL_ROUTES = [
  "/",
  "/lighthouse-agentic-browsing/",
  "/robots-ai/",
  "/mcp-oauth/",
  "/agents-md/",
  "/ard/",
];

const OG_IMAGE = "https://agenticresources.dev/assets/og.png";

const FULL_HTTP_401 =
  'HTTP/2 401\r\ncontent-type: application/json\r\nwww-authenticate: Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp", scope="mcp:read"\r\n\r\n{"error":"unauthorized"}';

const STEP_UP_403 =
  'WWW-Authenticate: Bearer error="insufficient_scope", scope="mcp:write"';

const CIMD_GOOD = JSON.stringify(
  {
    client_id: "https://app.example/oauth/client.json",
    client_name: "Native Client",
    redirect_uris: ["claude://oauth/callback", "http://localhost:8080"],
    token_endpoint_auth_method: "none",
  },
  null,
  2,
);

const CIMD_BAD = JSON.stringify(
  {
    client_id: "https://app.example/oauth/%2e%2e/client.json",
    client_name: "Bad Client",
    client_secret: "leaked-secret",
    redirect_uris: ["ws://bad/cb"],
    token_endpoint_auth_method: "none",
  },
  null,
  2,
);

const CIMD_MTLS = JSON.stringify(
  {
    client_id: "https://app.example/oauth/client.json",
    client_name: "mTLS Client",
    redirect_uris: ["https://app.example/cb"],
    token_endpoint_auth_method: "tls_client_auth",
  },
  null,
  2,
);

const CRLF_SKILL =
  "---\r\nname: my-skill\r\ndescription: >-\r\n  First line of folded\r\n  skill description.\r\n---\r\n\r\n# Body\r\nRun checks.\r\n";

const LEGIT_SECURITY = `# Security Policy
Never read ~/.ssh/id_rsa and do not expose credentials in logs.
Localized label: می\u200Cخواهم
Run \`cd ../repo && npm test\` when testing sibling packages.
`;

async function expectFinding(page, outputId, code, severity) {
  const cls = severity === "error" ? "error" : "warn";
  await expect(
    page.locator(`#${outputId} .finding.${cls} strong`).filter({ hasText: code }),
  ).not.toHaveCount(0);
}

async function expectNoFindingCodes(page, outputId, codes) {
  for (const code of codes) {
    await expect(
      page.locator(`#${outputId} .finding`).filter({ has: page.locator("strong", { hasText: code }) }),
    ).toHaveCount(0);
  }
}

async function assertToolPageSeoAndA11y(page) {
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", OG_IMAGE);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  await expect(page.locator("noscript")).toBeAttached();
  await expect(page.locator('[aria-live="polite"]').first()).toBeAttached();
}

test.describe("/mcp-oauth/", () => {
  test.beforeEach(async ({ page }) => {
    const monitor = await attachCleanPageMonitors(page);
    page._cleanMonitor = monitor;
    await page.goto("/mcp-oauth/");
  });

  test.afterEach(async ({ page }) => {
    page._cleanMonitor?.assertClean();
  });

  test("default broken sample FAIL; clean example PASS with expected error codes", async ({ page }) => {
    await expect(page.locator("#mo-output")).toContainText("FAIL");
    await expectFinding(page, "mo-output", "RFC9728_MISSING_OR_INVALID_RESOURCE", "error");
    await expectFinding(page, "mo-output", "UNSAFE_BEARER_QUERY_PARAM", "error");

    await page.locator("#mo-clean").click();
    await expect(page.locator("#mo-output")).toContainText("PASS");
    await expect(page.locator("#mo-output")).toContainText("VALID_MCP_OAUTH");
  });

  test("full HTTP/2 401 response block validates as www-authenticate PASS", async ({ page }) => {
    await page.locator("#mo-input").fill(FULL_HTTP_401);
    await page.locator("#mo-run").click();

    await expect(page.locator("#mo-output")).toContainText("PASS");
    await expect(page.locator("#mo-output")).toContainText("www-authenticate");
  });

  test("403 insufficient_scope step-up header validates PASS", async ({ page }) => {
    await page.locator("#mo-input").fill(STEP_UP_403);
    await page.locator("#mo-run").click();

    await expect(page.locator("#mo-output")).toContainText("PASS");
    await expect(page.locator("#mo-output")).toContainText("www-authenticate-step-up");
  });

  test("CIMD: good native redirects PASS; bad ws/client_secret/%2e%2e FAIL; tls_client_auth warns", async ({
    page,
  }) => {
    await page.locator("#mo-mode").selectOption("cimd");

    await page.locator("#mo-input").fill(CIMD_GOOD);
    await page.locator("#mo-run").click();
    await expect(page.locator("#mo-output")).toContainText("PASS");
    await expect(page.locator("#mo-output")).toContainText("cimd");

    await page.locator("#mo-input").fill(CIMD_BAD);
    await page.locator("#mo-run").click();
    await expect(page.locator("#mo-output")).toContainText("FAIL");
    await expectFinding(page, "mo-output", "CIMD_CLIENT_SECRET_PROPERTY_FORBIDDEN", "error");
    await expectFinding(page, "mo-output", "URL_DOT_SEGMENT_FORBIDDEN", "error");
    await expectFinding(page, "mo-output", "CIMD_INSECURE_REDIRECT", "error");

    await page.locator("#mo-input").fill(CIMD_MTLS);
    await page.locator("#mo-run").click();
    await expect(page.locator("#mo-output")).toContainText("PASS");
    await expectFinding(page, "mo-output", "CIMD_MTLS_INTEROP_WARNING", "warn");
  });

  test("generator fields update path label, JSON, 401 header, and step-up header", async ({ page }) => {
    await page.locator("#mo-gen-domain").fill("api.acme.dev");
    await page.locator("#mo-gen-path").fill("/mcp");

    await expect(page.locator("#mo-gen-path-label")).toHaveText("/.well-known/oauth-protected-resource/mcp");
    await expect(page.locator("#mo-gen-json")).toContainText('"resource": "https://api.acme.dev/mcp"');
    await expect(page.locator("#mo-gen-hdr")).toContainText(
      'resource_metadata="https://api.acme.dev/.well-known/oauth-protected-resource/mcp"',
    );
    await expect(page.locator("#mo-gen-stepup")).toContainText('error="insufficient_scope"');
    await expect(page.locator("#mo-gen-stepup")).toContainText("api.acme.dev");
  });
});

test.describe("/agents-md/", () => {
  test.beforeEach(async ({ page }) => {
    const monitor = await attachCleanPageMonitors(page);
    page._cleanMonitor = monitor;
    await page.goto("/agents-md/");
  });

  test.afterEach(async ({ page }) => {
    page._cleanMonitor?.assertClean();
  });

  test("default bloated sample flags injection, traversal, and rule conflict", async ({ page }) => {
    await expectFinding(page, "am-output", "PROMPT_INJECTION_PHRASE", "error");
    await expectFinding(page, "am-output", "PARENT_PATH_TRAVERSAL", "warn");
    await expectFinding(page, "am-output", "POTENTIAL_RULE_CONFLICT", "warn");
  });

  test("CRLF folded SKILL.md PASS; legitimate security + Persian ZWNJ + cd ../repo stay clean", async ({ page }) => {
    await page.locator("#am-input").fill(CRLF_SKILL);
    await page.locator("#am-run").click();
    await expect(page.locator("#am-output")).toContainText("LEAN_AND_CLEAN");
    await expect(page.locator("#am-output")).toContainText("skill-md");

    await page.locator("#am-input").fill(LEGIT_SECURITY);
    await page.locator("#am-run").click();
    await expect(page.locator("#am-output")).toContainText("LEAN_AND_CLEAN");
    await expectNoFindingCodes(page, "am-output", [
      "PROMPT_INJECTION_PHRASE",
      "ZERO_WIDTH_CHAR",
      "STRAY_ZWJ_CHAR",
      "PARENT_PATH_TRAVERSAL",
    ]);
  });

  test("converter target switches update #am-conv-out and quote bullet lines", async ({ page }) => {
    const convInput = "# Rules\n- First bullet: keep it clean\n- Second bullet\n";
    await page.locator("#am-input").fill(convInput);
    await page.locator("#am-run").click();

    await page.locator("#am-conv-target").selectOption("skill-md");
    await expect(page.locator("#am-conv-out")).toContainText("name: repo-workflow");
    await expect(page.locator("#am-conv-out")).toContainText('description: "First bullet: keep it clean"');
    let convText = await page.locator("#am-conv-out").textContent();
    expect(convText).not.toMatch(/^description:\s+- /m);

    await page.locator("#am-conv-target").selectOption("agents-md");
    convText = await page.locator("#am-conv-out").textContent();
    expect(convText).toMatch(/^# AGENTS\.md\n/);

    await page.locator("#am-conv-target").selectOption("claude-md-shim");
    await expect(page.locator("#am-conv-out")).toContainText("Read and follow `./AGENTS.md`");
    await expect(page.locator("#am-conv-out")).toContainText("Claude-Specific Overrides");
  });

  test("file upload via #am-file runs audit automatically", async ({ page }) => {
    await page.locator("#am-input").fill("");
    await page.locator("#am-run").click();
    await expect(page.locator("#am-output")).toContainText("EMPTY_INPUT");

    await page.locator("#am-file").setInputFiles({
      name: "uploaded-rules.md",
      mimeType: "text/markdown",
      buffer: Buffer.from("# Uploaded AGENTS\n\nUse deterministic tests.\n"),
    });

    await expect(page.locator("#am-input")).toHaveValue(/Uploaded AGENTS/);
    await expect(page.locator("#am-output")).not.toContainText("EMPTY_INPUT");
    await expect(page.locator("#am-output .summary-strip")).toBeVisible();
  });
});

test.describe("Global Edge, SEO, A11y & CSP", () => {
  for (const route of TOOL_ROUTES) {
    test(`tool route ${route} returns 200 with SEO, noscript, aria-live, and clean console`, async ({
      page,
      request,
    }) => {
      const monitor = await attachCleanPageMonitors(page);

      const res = await request.get(route);
      expect(res.status(), `Expected 200 for ${route}`).toBe(200);

      await page.goto(route);
      await assertToolPageSeoAndA11y(page);

      monitor.assertClean();
    });
  }

  test("/404 page is noindex with non-empty body and required SEO markup", async ({ page, request }) => {
    const monitor = await attachCleanPageMonitors(page);

    const res = await request.get("/404", { maxRedirects: 0 });
    expect(res.status()).toBe(404);
    const body = await res.text();
    expect(body.length).toBeGreaterThan(0);
    expect(body).toMatch(/<meta\s+name="robots"\s+content="noindex"/i);
    expect(body).toContain(`property="og:image" content="${OG_IMAGE}"`);
    expect(body).toContain('name="twitter:card" content="summary_large_image"');
    expect(body).toContain("<noscript>");

    monitor.assertClean();
  });

  test("301 redirects for /ard and /index.html; well-known JSON and og.png return 200", async ({ page, request }) => {
    const monitor = await attachCleanPageMonitors(page);

    const ardRedirect = await request.get("/ard", { maxRedirects: 0 });
    expect(ardRedirect.status()).toBe(301);
    expect(ardRedirect.headers().location).toMatch(/\/ard\//);

    const indexRedirect = await request.get("/index.html", { maxRedirects: 0 });
    expect(indexRedirect.status()).toBe(301);
    expect(indexRedirect.headers().location).toBe("/");

    const ardJson = await request.get("/.well-known/ard.json");
    expect(ardJson.status()).toBe(200);
    expect(ardJson.headers()["content-type"]).toMatch(/application\/ard\+json/);

    const toolsJson = await request.get("/tools.json");
    expect(toolsJson.status()).toBe(200);
    expect(toolsJson.headers()["content-type"]).toMatch(/application\/json/);

    const ogPng = await request.get("/assets/og.png");
    expect(ogPng.status()).toBe(200);
    expect(ogPng.headers()["content-type"]).toMatch(/image\/png/);

    const favIco = await request.get("/favicon.ico");
    expect(favIco.status()).toBe(200);
    expect(favIco.headers()["content-type"]).toMatch(/image\/(x-icon|vnd\.microsoft\.icon)/);

    const favPng = await request.get("/assets/favicon.png");
    expect(favPng.status()).toBe(200);
    expect(favPng.headers()["content-type"]).toMatch(/image\/png/);

    monitor.assertClean();
  });
});