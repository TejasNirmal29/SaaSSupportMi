/** Product branding — keep free of legacy vendor naming in code. */
export const APP_NAME = "Support MI";
export const APP_COMPANY = "Iravya";

/** Public app base URL (no trailing slash). */
export function appPublicUrl(path = ""): string {
  const base = (
    process.env.APP_PUBLIC_URL ||
    process.env.FRONTEND_BASE_URL ||
    "http://localhost:5173"
  ).replace(/\/$/, "");
  if (!path) return base;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function mailFromHeader(smtpUser: string | undefined): string {
  return `"${APP_NAME}" <${smtpUser ?? "noreply@localhost"}>`;
}
