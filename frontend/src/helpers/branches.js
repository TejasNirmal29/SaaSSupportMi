/** Shared branch label / option helpers for selects and detail views. */

export function formatBranchLabel(branch) {
  if (!branch) return "—";
  const name = branch.name || branch.label || "";
  const code = branch.code;
  return code ? `${name} (${code})` : name || "—";
}

export function toBranchOptions(branches = [], { includeInactive = false } = {}) {
  return (Array.isArray(branches) ? branches : [])
    .filter((b) => includeInactive || b.isActive !== false)
    .map((b) => ({
      value: b.id,
      label: formatBranchLabel(b),
      disabled: b.isActive === false,
    }));
}
