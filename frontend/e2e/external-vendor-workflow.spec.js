import { test, expect } from "@playwright/test";

test.describe("Unified Ticket Management E2E", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/auth/org");
    await page.getByLabel("Email", { exact: true }).fill("admin@igi-demo.local");
    await page.getByLabel("Password", { exact: true }).fill("Demo@12345");
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await page.waitForURL(/\/(super-admin|agent)/, { timeout: 15000 });
  });

  test("creates an internal ticket and verifies its API ID, details, and list row", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/super-admin/tickets/new");
    await expect(page.getByText("Internal Ticket", { exact: true })).toBeVisible({ timeout: 10000 });
    const subject = `E2E Internal Server Check ${Date.now()}`;
    await page.locator("#subject").fill(subject);
    await page.locator("#description").fill("Routine UPS battery check in Pune server room.");
    const createResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === "POST" && url.pathname.endsWith("/api/v1/tickets");
    });
    const ticketReadPromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === "GET" && /^\/api\/v1\/tickets\/[a-z0-9]+$/i.test(url.pathname);
    });
    await page.getByRole("button", { name: /Create Ticket|Submit/i }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.status(), await createResponse.text()).toBe(201);
    const payload = await createResponse.json();
    expect(payload.success).toBe(true);
    const ticket = payload.data?.data ?? payload.data;
    expect(ticket?.id).toMatch(/^[a-z0-9]+$/i);
    expect(ticket?.subject).toBe(subject);

    await page.waitForURL((url) => url.pathname === `/super-admin/tickets/${ticket.id}`, { timeout: 15000 });
    const ticketRead = await ticketReadPromise;
    expect(ticketRead.status()).toBe(200);
    const persistedTicket = await ticketRead.json();
    expect((persistedTicket.data?.data ?? persistedTicket.data)?.subject).toBe(subject);
    expect((persistedTicket.data?.data ?? persistedTicket.data)?.ticketNo).toBe(ticket.ticketNo);
    expect(new URL(page.url()).pathname).not.toBe("/super-admin/tickets/new");
    await expect(page.getByText(subject, { exact: true })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: "e2e/screenshots/created-internal-ticket.png", fullPage: true });

    const listResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === "GET" && url.pathname.endsWith("/api/v1/tickets");
    });
    await page.goto("/super-admin/tickets");
    const listResponse = await listResponsePromise;
    expect(listResponse.status()).toBe(200);
    const listPayload = await listResponse.json();
    const listedTickets = listPayload.data?.data ?? listPayload.data;
    expect(listedTickets.map((item) => item.ticketNo)).toContain(ticket.ticketNo);
    const createdRow = page.getByRole("row").filter({ hasText: ticket.ticketNo });
    await expect(createdRow).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: "e2e/screenshots/tickets-all-populated.png", fullPage: true });
  });

  test("creates a vendor ticket, records approval, and verifies the vendor list", async ({ page }) => {
    test.skip(process.env.VENDOR_E2E_EMAIL_SAFE !== "true", "Vendor workflow sends email; set VENDOR_E2E_EMAIL_SAFE=true only with local SMTP capture configured");
    await page.goto("/super-admin/tickets/new");
    await page.getByText("Vendor Ticket", { exact: true }).click();
    await expect(page.getByText("External Vendor", { exact: true })).toBeVisible();

    // Select Vendor
    await page.locator("#vendorId").click();
    await page.getByText(/Apex CCTV & Security Systems/i).first().click();

    const subject = `E2E Vendor CCTV Repair ${Date.now()}`;
    await page.locator("#subject").fill(subject);
    await page.locator("#description").fill("Gate 2 CCTV camera offline; vendor dispatch required.");
    const createResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === "POST" && url.pathname.endsWith("/api/v1/tickets");
    });
    const ticketReadPromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === "GET" && /^\/api\/v1\/tickets\/[a-z0-9]+$/i.test(url.pathname);
    });
    await page.getByRole("button", { name: /Create Ticket|Submit/i }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.status(), await createResponse.text()).toBe(201);
    const payload = await createResponse.json();
    expect(payload.success).toBe(true);
    const ticket = payload.data?.data ?? payload.data;
    expect(ticket?.id).toMatch(/^[a-z0-9]+$/i);
    expect(ticket?.subject).toBe(subject);

    await page.waitForURL((url) => url.pathname === `/super-admin/tickets/${ticket.id}`, { timeout: 15000 });
    const ticketRead = await ticketReadPromise;
    expect(ticketRead.status()).toBe(200);
    const persistedTicket = await ticketRead.json();
    expect((persistedTicket.data?.data ?? persistedTicket.data)?.subject).toBe(subject);
    expect((persistedTicket.data?.data ?? persistedTicket.data)?.approvalStatus).toBe("PENDING_APPROVAL");
    expect((persistedTicket.data?.data ?? persistedTicket.data)?.fulfillmentType).toBe("EXTERNAL_VENDOR");
    expect(new URL(page.url()).pathname).not.toBe("/super-admin/tickets/new");
    await expect(page.getByText(subject, { exact: true })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: "e2e/screenshots/created-vendor-ticket.png", fullPage: true });

    await page.goto("/super-admin/tickets");
    const approvalRow = page.getByRole("row").filter({ hasText: ticket.ticketNo });
    await expect(approvalRow).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Pending Approvals" }).click();
    await expect(page.getByRole("row").filter({ hasText: ticket.ticketNo })).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Vendor Tickets" }).click();
    await expect(page.getByRole("row").filter({ hasText: ticket.ticketNo })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: "e2e/screenshots/tickets-vendor-populated.png", fullPage: true });
  });
});
