import { expect } from "@playwright/test";

const api = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:5000/api/v1";

export async function loginAsTestOrgUser(request, role = "admin") {
  const isEmployee = role === "employee";
  const response = await request.post(`${api}/auth/org/login`, {
    data: {
      orgSlug: process.env.E2E_ORG_SLUG,
      email: isEmployee ? process.env.E2E_EMPLOYEE_EMAIL : process.env.E2E_ADMIN_EMAIL,
      password: isEmployee ? process.env.E2E_EMPLOYEE_PASSWORD : process.env.E2E_ADMIN_PASSWORD,
    },
  });
  expect(response.ok(), `synthetic ${role} account must authenticate`).toBeTruthy();
  return (await response.json()).data;
}

export async function installSession(page, session) {
  await page.addInitScript(({ token, user }) => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token, user, clockLog: null, clockedIn: false }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, { token: session.token, user: session.user });
}
