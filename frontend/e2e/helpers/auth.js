import { expect } from "@playwright/test";

async function getSession(apiBase, email, password) {
  const response = await fetch(`${apiBase.replace(/\/$/, "")}/auth/org/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ orgSlug: "igi-demo", email, password }),
  });
  const body = await response.json();
  if (!response.ok || !body?.data?.token || !body?.data?.user) {
    throw new Error(`Isolated E2E login failed with HTTP ${response.status}: ${body?.message ?? "invalid session response"}`);
  }
  return {
    token: body.data.token,
    user: body.data.user,
    clockLog: body.data.clockLog ?? null,
    clockedIn: Boolean(body.data.clockedIn),
  };
}

export async function loginAsOrgUser(page, {
  email = "admin@igi-demo.local",
  password = "Demo@12345",
  rolePath = /\/(super-admin|agent)/,
} = {}) {
  const apiBase = process.env.PLAYWRIGHT_API_URL || process.env.VITE_BASE_URL || "http://127.0.0.1:5000/api/v1";
  const session = await getSession(apiBase, email, password);
  const homePath = session.user.role === "EMPLOYEE" ? "/agent/home" : "/super-admin/home";
  await page.addInitScript((auth) => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify(auth),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, session);
  await page.goto(homePath);
  await expect(page).toHaveURL(rolePath, { timeout: 15000 });
}
