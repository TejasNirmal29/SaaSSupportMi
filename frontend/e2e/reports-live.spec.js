import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { loginAsOrgUser } from "./helpers/auth.js";

const api = process.env.PLAYWRIGHT_API_URL || process.env.VITE_BASE_URL || "http://127.0.0.1:5000/api/v1";

test("authenticated Reports tabs, filters and exports use local database results", async ({ page, request }) => {
  const anonymous = await request.get(`${api}/reports/overview?preset=this_month`);
  expect([401, 403]).toContain(anonymous.status());

  await loginAsOrgUser(page);
  const responses = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname.includes("/reports/")) {
      responses.push({ url: response.url(), status: response.status() });
    }
  });

  const capabilityResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/reports/capabilities"),
  );
  await page.goto("/super-admin/performance");
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: /Overview/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /Users/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /Customers/ })).toBeVisible();

  const capabilityResponse = await capabilityResponsePromise;
  expect(capabilityResponse.status()).toBe(200);
  const capabilities = (await capabilityResponse.json()).data;
  if (capabilities.vendors) await expect(page.getByRole("tab", { name: /Vendors/ })).toBeVisible();

  const presetResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith("/reports/overview") && url.searchParams.get("preset") === "last_month";
  });
  await page.getByText("This Month", { exact: true }).last().click();
  await page.getByText("Last Month", { exact: true }).click();
  expect((await presetResponse).status()).toBe(200);

  await page.getByRole("tab", { name: /Users/ }).click();
  const userSearch = page.getByPlaceholder("Name / city / ID");
  await userSearch.fill("QA-REPORT-NO-MATCH");
  const userResponse = await page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith("/reports/technicians") && url.searchParams.get("search") === "QA-REPORT-NO-MATCH";
  });
  expect(userResponse.status()).toBe(200);

  await page.getByRole("tab", { name: /Customers/ }).click();
  const customerSearch = page.getByPlaceholder("Company name / city");
  await customerSearch.fill("QA-REPORT-NO-MATCH");
  const customerResponse = await page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith("/reports/customers") && url.searchParams.get("search") === "QA-REPORT-NO-MATCH";
  });
  expect(customerResponse.status()).toBe(200);

  if (capabilities.vendors) {
    await page.getByRole("tab", { name: /Vendors/ }).click();
    const vendorSearch = page.getByPlaceholder("Search vendor name or code");
    await vendorSearch.fill("QA-REPORT-NO-MATCH");
    const vendorResponse = await page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/reports/vendors") && url.searchParams.get("search") === "QA-REPORT-NO-MATCH";
    });
    expect(vendorResponse.status()).toBe(200);

    await page.getByRole("button", { name: "Export Vendors" }).click();
    const vendorDownloadPromise = page.waitForEvent("download");
    const vendorExportPromise = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith("/reports/export/vendors/csv"),
    );
    await page.getByRole("menuitem", { name: /CSV/ }).click();
    const vendorDownload = await vendorDownloadPromise;
    const vendorExport = await vendorExportPromise;
    expect(vendorExport.status()).toBe(200);
    const vendorCsv = await readFile(await vendorDownload.path(), "utf8");
    expect(vendorCsv).toContain("Vendor,Code,Status,Assignments");
    expect(new URL(vendorExport.url()).searchParams.get("search")).toBe("QA-REPORT-NO-MATCH");
  }

  expect(responses.filter((response) => response.status >= 400)).toEqual([]);
});
