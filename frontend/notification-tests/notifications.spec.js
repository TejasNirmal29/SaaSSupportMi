import { test, expect } from "@playwright/test";

for (const theme of ["light", "dark"]) {
  for (const width of [390, 1280]) {
    test(`${theme} notifications at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      let rows = Array.from({ length: 18 }, (_, i) => ({ id: String(i + 1),
        type: i ? "TICKET_STATUS_CHANGED" : "TICKET_CREATED", title: i ? "Status changed" : "New ticket",
        body: `Ticket TEST-${i + 1} needs attention`, entityType: "Ticket", entityId: `ticket-${i + 1}`,
        isRead: false, createdAt: "2026-12-15T10:00:00.000Z" }));
      await page.route(/\/notifications(?:\/|\?|$)/, async (route) => {
        const req = route.request(), url = new URL(req.url());
        const headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS",
          "access-control-allow-headers": "*" };
        if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        let data;
        if (url.pathname.endsWith("/unread-count")) data = { count: rows.filter((r) => !r.isRead).length };
        else if (url.pathname.endsWith("/read-all")) { rows = rows.map((r) => ({ ...r, isRead: true })); data = { updated: rows.length }; }
        else if (url.pathname.endsWith("/read")) {
          const ids = req.postDataJSON().ids;
          rows = rows.map((r) => ids.includes(r.id) ? { ...r, isRead: true } : r); data = { updated: ids.length };
        } else {
          const filter = url.searchParams.get("filter"), pageNo = Number(url.searchParams.get("page") || 1);
          const filtered = rows.filter((r) => filter === "read" ? r.isRead : filter === "unread" ? !r.isRead : true);
          data = { data: filtered.slice((pageNo - 1) * 15, pageNo * 15),
            meta: { page: pageNo, total: filtered.length, hasMore: pageNo * 15 < filtered.length } };
        }
        return route.fulfill({ json: { success: true, data }, headers });
      });
      await page.goto(`/notification-tests/?theme=${theme}`);
      const bell = page.getByRole("button", { name: /Notifications, 18 unread/ });
      await expect(bell).toBeVisible();
      await bell.click();
      const panel = page.getByRole("dialog", { name: "Notifications" });
      await expect(panel.getByText("Ticket TEST-1 needs attention")).toBeVisible();
      const box = await panel.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      const colors = await panel.evaluate((el) => ({
        background: getComputedStyle(el).backgroundColor,
        text: getComputedStyle(el.querySelector(".mi-notifications__title")).color,
        body: getComputedStyle(el.querySelector(".mi-notifications__body")).color,
      }));
      expect(colors.text).not.toBe(colors.background);
      const contrast = (foreground, background) => {
        const luminance = (color) => {
          const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => {
            const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
        };
        const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
        return (values[0] + .05) / (values[1] + .05);
      };
      expect(contrast(colors.text, colors.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.body, colors.background)).toBeGreaterThanOrEqual(4.5);
      await panel.getByRole("button", { name: "Load more" }).click();
      await expect(panel.getByText("Ticket TEST-18 needs attention")).toBeVisible();
      await panel.getByText("Unread", { exact: true }).first().click();
      await panel.getByRole("button", { name: "Mark read" }).first().click();
      await panel.locator(".ant-segmented").getByText("Read", { exact: true }).click();
      await expect(panel.getByText("Ticket TEST-1 needs attention")).toBeVisible();
      await panel.getByRole("button", { name: "Mark all read" }).click();
      await panel.getByText("Unread", { exact: true }).first().click();
      await expect(panel.getByText("You’re all caught up.")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Notifications, 0 unread/ })).toBeFocused();
    });
  }
}

test("notification errors can be retried and empty state is useful", async ({ page }) => {
  let failed = false;
  await page.route(/\/notifications(?:\/|\?|$)/, async (route) => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname.endsWith("/unread-count")) return route.fulfill({ json: { success: true, data: { count: 0 } }, headers });
    if (!failed) { failed = true; return route.fulfill({ status: 500, json: { success: false, message: "Unavailable" }, headers }); }
    return route.fulfill({ json: { success: true, data: { data: [], meta: { total: 0, hasMore: false } } }, headers });
  });
  await page.goto("/notification-tests/?theme=dark");
  await page.getByRole("button", { name: /Notifications/ }).click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await expect(panel.getByText("Could not load notifications.")).toBeVisible();
  await panel.getByRole("button", { name: "Retry" }).click();
  await expect(panel.getByText("No notifications yet.")).toBeVisible();
});

test("platform quote notices open the quote management section", async ({ page }) => {
  await page.route(/\/notifications(?:\/|\?|$)/, async (route) => {
    const url = new URL(route.request().url()), headers = { "access-control-allow-origin": "*" };
    const data = url.pathname.endsWith("/unread-count") ? { count: 1 } : { data: [{
      id: "quote-1", type: "ENTERPRISE_QUOTE_REQUEST", title: "New Enterprise quote request",
      body: "A business requested a plan quote.", entityType: "EnterpriseQuoteRequest", entityId: "quote-1",
      isRead: false, createdAt: "2026-12-15T10:00:00.000Z",
    }], meta: { total: 1, hasMore: false } };
    return route.fulfill({ json: { success: true, data }, headers });
  });
  await page.goto("/notification-tests/?role=PLATFORM_SUPER_ADMIN");
  await page.getByRole("button", { name: /Notifications, 1 unread/ }).click();
  await page.getByRole("button", { name: /New Enterprise quote request/ }).click();
  await expect(page).toHaveURL(/\/platform\/plans#enterprise-quotes$/);
});
