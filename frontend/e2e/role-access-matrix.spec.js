import { expect, test } from "@playwright/test";
import { loginAsOrgUser } from "./helpers/auth.js";

const employeeProfiles = [
  { label: "Pune branch representative", email: "pune.rep@igi-demo.local", canCreateTickets: true },
  { label: "Pune branch head", email: "pune.head@igi-demo.local", canCreateTickets: true },
  { label: "Mumbai branch representative", email: "mumbai.rep@igi-demo.local", canCreateTickets: true },
  { label: "Mumbai branch head", email: "mumbai.head@igi-demo.local", canCreateTickets: true },
  { label: "security surveillance lead", email: "security@igi-demo.local", canCreateTickets: false },
];

for (const profile of employeeProfiles) {
  test(`${profile.label} receives the correct employee portal permissions`, async ({ page }) => {
    await loginAsOrgUser(page, { email: profile.email, rolePath: /\/agent/ });

    await page.goto("/agent/settings");
    await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "My organization", exact: true })).toHaveCount(0);

    await page.goto("/agent/tickets");
    await expect(page.getByRole("heading", { name: "Tickets" })).toBeVisible();

    await page.goto("/agent/tickets/new");
    if (profile.canCreateTickets) {
      await expect(page.getByRole("navigation", { name: "Ticket types" })).toBeVisible();
    } else {
      await expect(page).toHaveURL(/\/agent\/home$/);
    }
  });
}
