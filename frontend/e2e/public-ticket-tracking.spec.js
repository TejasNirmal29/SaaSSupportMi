import { test, expect } from "@playwright/test";

const publicId = `SM-${"A".repeat(32)}`;
const summary = { publicId, ticketNo: "TKT-20260723-001", organizationName: "Acme", status: "OPEN",
  priority: "HIGH", createdAt: "2026-07-23T10:00:00Z", closedAt: null, verified: false, canVerify: true };

test("public ID lookup requests email verification for conversation", async ({ page }) => {
  await page.route("**/public/tickets/track?*", route => route.fulfill({ json: { data: summary } }));
  await page.route("**/public/tickets/verification", async route => {
    expect(route.request().postDataJSON()).toEqual({ publicId });
    await route.fulfill({ json: { message: "Check your email" } });
  });
  await page.goto("/track");
  await expect(page.getByLabel("Organization slug")).toHaveCount(0);
  await page.getByLabel("Public Ticket ID").fill(publicId);
  await page.getByRole("button", { name: "Track ticket" }).click();
  await expect(page.getByText("Ticket status")).toBeVisible();
  await page.getByRole("button", { name: "Email verification link" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
});

test("legacy links still resolve and verified links show the conversation", async ({ page }) => {
  await page.route("**/public/tickets/track?*", route => route.fulfill({ json: { data: summary } }));
  await page.goto("/track?org=acme&ticket=TKT-20260723-001");
  await expect(page.getByText("Ticket status")).toBeVisible();
  await page.route("**/public/tickets/verify", route => route.fulfill({ json: { data: {
    ...summary, verified: true, subject: "Printer issue", description: "Request details", comments: [], timeline: [],
  } } }));
  await page.goto("/track#verify=test-proof");
  await expect(page.getByText("Printer issue")).toBeVisible();
  await expect(page.getByText("Request details")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
});
