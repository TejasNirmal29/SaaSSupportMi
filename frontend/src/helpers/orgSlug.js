/**
 * Organization slug helpers.
 * Canonical format: lowercase kebab-case (a-z, 0-9, hyphens) — matches backend.
 */

/** Live typing: keep a trailing hyphen so users can type `acme-support`. */
export function normalizeSlugInput(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[_\s.]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-/g, "");
}

/** Final value for API / storage: trim edges. */
export function normalizeSlug(value) {
  return normalizeSlugInput(value).replace(/-$/g, "");
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_HINT =
  "Lowercase letters, numbers, and hyphens only (e.g. acme-support)";
