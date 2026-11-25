import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const api = process.env.REPORTS_TEST_API || process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:5000/api/v1";
const credentials = {
  orgSlug: process.env.REPORTS_TEST_ORG,
  email: process.env.REPORTS_TEST_EMAIL,
  password: process.env.REPORTS_TEST_PASSWORD,
};
const companyName = process.env.REPORTS_TEST_COMPANY;
const technicianName = process.env.REPORTS_TEST_TECH;

test("live Reports filters and exports use the authenticated database results", async ({ page, request }) => {
  const anonymous = await request.get(`${api}/reports/overview?preset=this_month`);
  expect(anonymous.status()).toBe(401);

  expect(credentials.email, "REPORTS_TEST_EMAIL must be supplied by the isolated fixture setup").toBeTruthy();
  expect(credentials.password, "REPORTS_TEST_PASSWORD must be supplied by the isolated fixture setup").toBeTruthy();
  expect(credentials.orgSlug, "REPORTS_TEST_ORG must be supplied by the isolated fixture setup").toBeTruthy();
  const login = await request.post(`${api}/auth/org/login`, {
    data: {
      orgSlug: credentials.orgSlug,
      email: credentials.email,
      password: credentials.password,
    },
  });
  expect(login.ok()).toBeTruthy();
  const loginBody = await login.json();
  const directOverview = await request.get(`${api}/reports/overview?preset=this_month&branchId=${encodeURIComponent(process.env.REPORTS_TEST_BRANCH)}`, {
    headers: { Authorization: `Bearer ${loginBody.data.token}` },
  });
  expect(directOverview.ok()).toBeTruthy();
  const directOverviewBody = await directOverview.json();
  expect(directOverviewBody.data.data.kpis.totalTickets).toBeGreaterThan(0);
  const session = {
    auth: JSON.stringify({
      token: loginBody.data.token,
      user: loginBody.data.user,
      clockLog: null,
      clockedIn: false,
    }),
    _persist: JSON.stringify({ version: -1, rehydrated: true }),
  };
  await page.addInitScript((stored, branchId) => {
    sessionStorage.setItem("persist:root", JSON.stringify(stored));
    localStorage.setItem("saassupportmi:branch", branchId);
  }, session, process.env.REPORTS_TEST_BRANCH);

  const reportResponses = [];
  page.on("response", (response) => {
    if (response.url().includes("/reports/")) {
      reportResponses.push({ url: response.url(), status: response.status() });
    }
  });

  await page.goto("/super-admin/performance");
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
  await expect(page.getByText("Total Tickets", { exact: false })).toBeVisible();

  const overviewExport = page.getByRole("button", { name: /Export Overview/ });
  await overviewExport.click();
  const overviewDownloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /CSV/ }).click();
  const overviewDownload = await overviewDownloadPromise;
  const overviewPath = await overviewDownload.path();
  expect(overviewDownload.suggestedFilename()).toMatch(/overview.*\.csv/i);
  const overviewCsv = await readFile(overviewPath, "utf8");
  expect(overviewCsv).toContain("Total Tickets");

  await page.getByRole("tab", { name: /Users/ }).click();
  const usersPanel = page.locator(".ant-tabs-tabpane-active");
  const visibleTechnician = usersPanel.getByText(technicianName, { exact: true });
  await expect(visibleTechnician).toBeVisible();
  const userSearch = page.getByPlaceholder("Name / city / ID");
  await userSearch.fill("Aarav Reports Technician");
  await expect(visibleTechnician).toBeVisible();
  await userSearch.fill("No Matching Reports User");
  await expect(visibleTechnician).toHaveCount(0);
  await userSearch.fill("Aarav Reports Technician");
  await expect(visibleTechnician).toBeVisible();
  await page.getByRole("button", { name: /Export User Performance/ }).click();
  const userDownloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /CSV/ }).click();
  const userDownload = await userDownloadPromise;
  expect(userDownload.suggestedFilename()).toMatch(/leaderboard.*\.csv/i);
  const userCsv = await readFile(await userDownload.path(), "utf8");
  expect(userCsv).toContain(technicianName);
  expect(userCsv).toContain(process.env.REPORTS_TEST_EMPLOYEE_ID);
  const userExportResponse = reportResponses.find((response) =>
    response.url.includes("/reports/export/leaderboard/csv"),
  );
  expect(userExportResponse).toBeTruthy();
  const userExportUrl = new URL(userExportResponse.url);
  expect(userExportUrl.searchParams.get("search")).toBe(technicianName);
  expect(userExportUrl.searchParams.get("preset")).toBe("this_month");
  expect(userExportUrl.searchParams.get("branchId")).toBe(process.env.REPORTS_TEST_BRANCH);

  await usersPanel.getByRole("button", { name: "Detail" }).first().click();
  const userDetailExport = page.getByRole("button", { name: "Export User Report" });
  await expect(userDetailExport).toBeVisible();
  await userDetailExport.click();
  const userDetailDownloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /CSV/ }).click();
  const userDetailDownload = await userDetailDownloadPromise;
  const userDetailCsv = await readFile(await userDetailDownload.path(), "utf8");
  expect(userDetailCsv).toContain(technicianName);
  const userDetailResponse = reportResponses.find((response) =>
    response.url.includes("/reports/export/technician-detail/csv"),
  );
  expect(new URL(userDetailResponse.url).searchParams.get("technicianId")).toBe(process.env.REPORTS_TEST_TECH_ID);

  await page.getByRole("tab", { name: /Customers/ }).click();
  const customersPanel = page.locator(".ant-tabs-tabpane-active");
  const visibleCustomer = customersPanel.getByText(companyName, { exact: true });
  await expect(visibleCustomer).toBeVisible();
  const customerSearch = page.getByPlaceholder("Company name / city");
  await customerSearch.fill(companyName);
  await expect(visibleCustomer).toBeVisible();
  await page.getByRole("button", { name: /Export Customer Performance/ }).click();
  const customerDownloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /CSV/ }).click();
  const customerDownload = await customerDownloadPromise;
  expect(customerDownload.suggestedFilename()).toMatch(/site-overview.*\.csv/i);
  const customerCsv = await readFile(await customerDownload.path(), "utf8");
  expect(customerCsv).toContain(companyName);
  const customerExportResponse = reportResponses.find((response) =>
    response.url.includes("/reports/export/site-overview/csv"),
  );
  expect(customerExportResponse).toBeTruthy();
  const customerExportUrl = new URL(customerExportResponse.url);
  expect(customerExportUrl.searchParams.get("search")).toBe(companyName);
  expect(customerExportUrl.searchParams.get("preset")).toBe("this_month");
  expect(customerExportUrl.searchParams.get("branchId")).toBe(process.env.REPORTS_TEST_BRANCH);

  await customersPanel.getByRole("button", { name: "Detail" }).first().click();
  const customerDetailExport = page.getByRole("button", { name: "Export Customer Report" });
  await expect(customerDetailExport).toBeVisible();
  await customerDetailExport.click();
  const customerDetailDownloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /CSV/ }).click();
  const customerDetailDownload = await customerDetailDownloadPromise;
  const customerDetailCsv = await readFile(await customerDetailDownload.path(), "utf8");
  expect(customerDetailCsv).toContain(companyName);
  const customerDetailResponse = reportResponses.find((response) =>
    response.url.includes("/reports/export/customer-detail/csv"),
  );
  expect(new URL(customerDetailResponse.url).searchParams.get("customerId")).toBe(process.env.REPORTS_TEST_CUSTOMER_ID);

  expect(reportResponses.length).toBeGreaterThanOrEqual(3);
  expect(reportResponses.every((response) => response.status === 200)).toBeTruthy();
  test.info().attach("reports-observed-apis.json", {
    body: Buffer.from(JSON.stringify(reportResponses, null, 2)),
    contentType: "application/json",
  });
  // Downloads are opened and parsed by the runner in the audit command after saving.
  test.info().attach("download-names.json", {
    body: Buffer.from(JSON.stringify([
      overviewDownload.suggestedFilename(),
      userDownload.suggestedFilename(),
      customerDownload.suggestedFilename(),
    ])),
    contentType: "application/json",
  });
  await page.screenshot({ path: "test-results/reports-live.png", fullPage: true });
  expect(overviewPath).toBeTruthy();
});
