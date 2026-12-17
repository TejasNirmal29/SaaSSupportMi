import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const user = { id: "test", name: "Test Admin", role: "ORG_ADMIN", isSystemAdmin: true, organizationId: "org-test", permissions: [], features: {} };
const initialSessions = [
  { id: "current", userAgent: "Mozilla/5.0 Windows Chrome/120 Safari/537", current: true, createdAt: "2026-12-15T09:00:00Z", lastSeenAt: "2026-12-15T10:00:00Z", ipAddress: "127.0.0.1" },
  { id: "other", userAgent: "Mozilla/5.0 Android Chrome/120 Mobile", current: false, createdAt: "2026-12-14T09:00:00Z", lastSeenAt: "2026-12-14T10:00:00Z" },
];
try {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    let sessions = [...initialSessions], allAttempts = 0, submitted;
    await page.addInitScript(u => {
      sessionStorage.setItem("persist:root", JSON.stringify({ auth: JSON.stringify({ token: "test-token", user: u }), _persist: JSON.stringify({ version: -1, rehydrated: true }) }));
    }, user);
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === "http://127.0.0.1:5179") return route.continue();
      const path = url.pathname, method = route.request().method();
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      let data = [], status = 200;
      if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (path.endsWith("/auth/me")) data = { user };
      else if (path.endsWith("/auth/security")) data = { enabled: true };
      else if (path.endsWith("/auth/security/sessions")) data = sessions;
      else if (path.endsWith("/auth/security/sessions/other") && method === "DELETE") { sessions = sessions.filter(s => s.id !== "other"); data = { revoked: true }; }
      else if (path.endsWith("/auth/security/logout-all")) { allAttempts++; status = allAttempts === 1 ? 403 : 200; data = { revoked: true }; }
      else if (path.endsWith("/support/videos")) data = { playlistUrl: "https://www.youtube.com/playlist?list=PLIWBPG9C7s6c", source: "snapshot", videos: [{ id: "hHLq8-TwrUo", title: "Support MI - Settings | User Guide", duration: "2:13" }] };
      else if (path.endsWith("/support/submissions") && method === "POST") { submitted = route.request().postDataJSON(); data = { id: "feedback-test" }; }
      else if (path.endsWith("/support/contact")) data = { phone: "+91 9326730094", email: "bhakti.mane@raccainfotech.com" };
      return route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(status === 200 ? { success: true, data } : { success: false, message: "Incorrect password" }) });
    });
    const base = "http://127.0.0.1:5179/super-admin/settings";
    await page.goto(base + "?section=feedback");
    await page.getByRole("button", { name: "Report a problem" }).click();
    await page.getByRole("radio", { name: "4 stars" }).click();
    await page.getByLabel("Subject", { exact: true }).fill("Ticket status issue");
    await page.getByLabel("Your feedback").fill("The ticket status did not update as expected.");
    await page.getByRole("button", { name: "Submit feedback" }).click();
    await page.getByText("Thanks for sharing your feedback.").waitFor();
    assert.equal(submitted.feedbackType, "issue");
    assert.equal(submitted.rating, 4);
    assert.equal(submitted.kind, "feedback");
    await page.getByRole("link", { name: "FAQs" }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Feedback horizontal overflow");
    await page.goto(base + "?section=devices");
    await page.getByText("This device", { exact: true }).waitFor();
    await page.getByRole("button", { name: /Sign out$/ }).click();
    await page.getByRole("button", { name: /Sign out$/ }).last().click();
    await page.getByText("Device signed out.").waitFor();
    await page.getByRole("button", { name: "Log out all devices" }).click();
    await page.getByLabel("Confirm your password").fill("test-password");
    await page.getByLabel("Authenticator code").fill("123456");
    await page.getByRole("button", { name: "Log out all devices" }).last().click();
    await page.getByText("Incorrect password").waitFor();
    await page.getByRole("button", { name: "Log out all devices" }).last().click();
    await page.waitForURL(url => /\/auth\/(login|org)$/.test(url.pathname));
    await page.goto(base + "?section=videos");
    await page.getByText("Support MI - Settings | User Guide").waitFor();
    assert.equal(await page.getByRole("link", { name: /Watch Support MI/ }).getAttribute("href"), "https://www.youtube.com/watch?v=hHLq8-TwrUo");
    await page.getByLabel("Search video guides").fill("no matching guide");
    await page.getByText("No videos match your search.").waitFor();
    await page.goto(base + "?section=faq");
    await page.getByLabel("Search FAQs").fill("password");
    await page.getByText("How do I change my password?").click();
    await page.getByText("Follow the prompts", { exact: false }).waitFor();
    await page.goto(base + "?section=expert");
    await page.getByRole("link", { name: "Call support" }).waitFor();
    await page.getByRole("link", { name: "Email support" }).waitFor();
    assert.equal(await page.getByText("Request assistance", { exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Horizontal overflow");
    await page.goto(base);
    const help = page.getByRole("button", { name: "Help & support" });
    if (viewport.width > 768) await help.hover(); else await help.click();
    await page.getByRole("button", { name: "FAQ", exact: true }).click();
    await page.waitForURL("**/super-admin/settings?section=faq");
    assert.match(await page.getByRole("button", { name: "Help & support" }).getAttribute("class"), /is-active/);
    await page.getByRole("button", { name: "Help & support" }).click();
    assert.equal(await page.getByRole("button", { name: "FAQ", exact: true }).getAttribute("aria-current"), "page");
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("button", { name: "Help & support" }).getAttribute("aria-expanded"), "false");
    await page.goto(base + "?section=devices");
    assert.match(await page.getByRole("button", { name: "Security & connections" }).getAttribute("class"), /is-active/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Settings navigation horizontal overflow");
    console.log("Settings, session actions and help screens passed at " + viewport.width + "px");
    await page.close();
  }
} finally { await browser.close(); }



