/** Only allow relative upload paths under tickets/proofs (no traversal). */
export function sanitizeProofPhotoUrls(
  urls: string[] | undefined | null,
): string[] {
  if (!urls?.length) return [];
  const safe: string[] = [];
  for (const raw of urls) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const normalized = raw.replace(/\\/g, "/").trim();
    if (normalized.includes("..") || normalized.startsWith("/")) continue;
    if (!normalized.startsWith("tickets/proofs/")) continue;
    if (!/^[a-zA-Z0-9/_.\-]+$/.test(normalized)) continue;
    safe.push(normalized);
  }
  return safe;
}
