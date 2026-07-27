export type SoftDeleteMeta = {
  deletedAt: Date | null;
  deletedByUserId: string | null;
  deleteReason?: string | null;
  restoredAt?: Date | null;
  restoredByUserId?: string | null;
};

export function excludeDeleted(): { deletedAt: null } {
  return { deletedAt: null };
}

export function softDeleteData(
  userId: string,
  reason?: string,
): Pick<
  SoftDeleteMeta,
  "deletedAt" | "deletedByUserId" | "deleteReason" | "restoredAt" | "restoredByUserId"
> {
  return {
    deletedAt: new Date(),
    deletedByUserId: userId,
    deleteReason: reason ?? null,
    restoredAt: null,
    restoredByUserId: null,
  };
}

export function restoreData(userId: string): Pick<
  SoftDeleteMeta,
  "deletedAt" | "deletedByUserId" | "deleteReason" | "restoredAt" | "restoredByUserId"
> {
  return {
    deletedAt: null,
    deletedByUserId: null,
    deleteReason: null,
    restoredAt: new Date(),
    restoredByUserId: userId,
  };
}
