/**
 * Allow only http(s) URLs for user-supplied links (e.g. Google Maps).
 * Blocks javascript:, data:, and other dangerous schemes.
 */
export function safeExternalUrl(raw) {
  if (raw == null) return null;
  const value = String(raw).trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}
