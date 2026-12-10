/**
 * Shared Playwright helpers: hermetically stub Cloudflare Insights beacon and
 * assert ZERO browser console errors, ZERO uncaught pageerrors, and ZERO CSP violations.
 */
import { expect } from "@playwright/test";

export async function attachCleanPageMonitors(page) {
  const errors = [];
  const cspViolations = [];

  await page.route("https://static.cloudflareinsights.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: "" })
  );
  await page.route("https://cloudflareinsights.com/**", (route) =>
    route.fulfill({ status: 204, body: "" })
  );

  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (/Content Security Policy|CSP/i.test(text)) cspViolations.push(text);
      else errors.push(`console.error: ${text}`);
    }
  });

  return {
    assertClean() {
      expect(cspViolations, `Unexpected CSP violations:\n${cspViolations.join("\n")}`).toEqual([]);
      expect(errors, `Unexpected browser errors:\n${errors.join("\n")}`).toEqual([]);
    },
  };
}
