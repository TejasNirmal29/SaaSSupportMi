/** Only allow relative upload paths under tickets/proofs (no traversal).
 * Supports legacy flat paths and org-sharded `orgs/<orgId>/tickets/proofs/...`.
 */
export function sanitizeProofPhotoUrls(
  urls: string[] | undefined | null,
): string[] {
  if (!urls?.length) return [];
  const safe: string[] = [];
  for (const raw of urls) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const normalized = raw.replace(/\\/g, "/").trim();
    if (normalized.includes("..") || normalized.startsWith("/")) continue;
    const isLegacy = normalized.startsWith("tickets/proofs/");
    const isOrgSharded = /^orgs\/[a-zA-Z0-9_-]+\/tickets\/proofs\//.test(
      normalized,
    );
    if (!isLegacy && !isOrgSharded) continue;
    if (!/^[a-zA-Z0-9/_.\-]+$/.test(normalized)) continue;
    safe.push(normalized);
  }
  return safe;
}

/** Absolute dir for org-scoped ticket uploads (creates if missing). */
export function orgTicketUploadRel(
  organizationId: string,
  kind: "proofs" | "attachments",
): string {
  const safeOrg = String(organizationId).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeOrg) throw new Error("Invalid organizationId for upload path");
  return `orgs/${safeOrg}/tickets/${kind}`;
}
