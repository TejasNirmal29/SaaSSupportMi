export function normalizeCustomerIndianMobile(value) {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (typeof value === "number" && (!Number.isSafeInteger(value) || value < 0)) return undefined;
  let phone = String(value).trim().replace(/[\s().-]/g, "");
  if (phone.startsWith("+91")) phone = phone.slice(3);
  else if (phone.startsWith("91") && phone.length === 12) phone = phone.slice(2);
  return /^[6-9]\d{9}$/.test(phone) ? phone : undefined;
}

export function isGoogleMapsUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    if (host === "maps.app.goo.gl") return true;
    if (host === "goo.gl") return /^\/maps(?:\/|$)/i.test(url.pathname);
    const allowedSuffix = /^(?:com|[a-z]{2,3}|co\.[a-z]{2})$/;
    const mapsSuffix = host.match(/^maps\.google\.(.+)$/)?.[1];
    if (mapsSuffix && allowedSuffix.test(mapsSuffix)) return true;
    const webSuffix = host.match(/^(?:www\.)?google\.(.+)$/)?.[1];
    return Boolean(webSuffix && allowedSuffix.test(webSuffix) && /^\/maps(?:\/|$)/i.test(url.pathname));
  } catch {
    return false;
  }
}
