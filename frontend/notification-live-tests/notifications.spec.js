import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const api = "http://127.0.0.1:4176";
const roles = ["org-owner", "administrator", "supervisor", "agent", "requester", "branch-head", "LEVEL_1", "LEVEL_2", "LEVEL_3"];
let fixture;
test.beforeAll(async ({ request }) => { fixture = await (await request.get(`${api}/fixtures`)).json(); });

for (const role of roles) {
  test(`${role} sees authorized notifications and persists read state`, async ({ page, request }) => {
    const account = fixture.accounts[role];
    const headers = { Authorization: `Bearer ${account.token}` };
    const response = await request.get(`${api}/api/notifications?limit=50`, { headers });
    expect(response.ok()).toBeTruthy();
    const rows = (await response.json()).data.data;
    expect(rows.length).toBeGreaterThan(0);
    await page.addInitScript((account) => sessionStorage.setItem("notification-test-account", JSON.stringify(account)), account);
    await page.goto("/notification-tests/?live=1&theme=light");
    const bell = page.getByRole("button", { name: /Notifications, \d+ unread/ });
    await bell.click();
    const panel = page.getByRole("dialog", { name: "Notifications" });
    await expect(panel.getByText(rows[0].title, { exact: true }).first()).toBeVisible();
    await expect(panel.getByText(rows[0].body, { exact: true }).first()).toBeVisible();
    await expect(panel.locator("time").first()).toBeVisible();
    await panel.getByRole("button", { name: "Mark all read" }).click();
    await expect(bell).toHaveAccessibleName("Notifications, 0 unread");
    await page.reload();
    await bell.click();
    await panel.locator(".ant-segmented").getByText("Read", { exact: true }).click();
    await expect(panel.getByText(rows[0].title, { exact: true }).first()).toBeVisible();
    if (role === "agent") {
      await panel.getByRole("button", { name: new RegExp(rows[0].title) }).first().click();
      await expect(page).toHaveURL(new RegExp(`/agent/tickets/${fixture.ticketId}$`));
    }
  });
}

test("a real comment reaches the requester without a page reload", async ({ page, request }) => {
  const requester = fixture.accounts.requester;
  await page.addInitScript((account) => sessionStorage.setItem("notification-test-account", JSON.stringify(account)), requester);
  await page.goto("/notification-tests/?live=1&theme=dark");
  await page.getByRole("button", { name: /Notifications, \d+ unread/ }).click();
  const response = await request.post(`${api}/api/tickets/${fixture.ticketId}/comments`, {
    headers: { Authorization: `Bearer ${fixture.accounts.administrator.token}` },
    data: { body: "A public update from support", isInternal: false },
  });
  expect(response.ok()).toBeTruthy();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("dialog", { name: "Notifications" }).getByText("New public comment")).toBeVisible();
});

test("a role without portal access cannot retrieve notifications", async ({ request }) => {
  const response = await request.get(`${api}/api/notifications`, {
    headers: { Authorization: `Bearer ${fixture.accounts["no-portal"].token}` },
  });
  expect(response.status()).toBe(403);
});

for (const theme of ["light", "dark"]) {
  test(`capture authenticated ${theme} notification panel`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((account) => sessionStorage.setItem("notification-test-account", JSON.stringify(account)), fixture.accounts.agent);
    await page.goto(`/notification-tests/?live=1&theme=${theme}`);
    await page.getByRole("button", { name: /Notifications, \d+ unread/ }).click();
    await expect(page.getByRole("dialog", { name: "Notifications" }).locator(".mi-notifications__title").filter({ hasText: /^New ticket$/ }).first()).toBeVisible();
    const dir = path.resolve("../docs/notification-screenshots");
    await mkdir(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, `${theme}.png`) });
  });
}
