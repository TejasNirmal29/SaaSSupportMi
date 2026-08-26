/**
 * Shared ticket detail helpers — reduces admin/agent view drift.
 */
import { safeExternalUrl } from "@helpers/safeUrl";
import { hasPermission, P } from "@helpers/permissions";

export { safeExternalUrl };

export function ticketActionPermissions(user, { systemAdminOnlyDelete = true } = {}) {
  const isSystemAdmin = Boolean(user?.isSystemAdmin);
  return {
    mapUrl: null,
    canUpdate: hasPermission(user, P.TICKETS_UPDATE),
    canAssign: hasPermission(user, P.TICKETS_ASSIGN),
    canClose: hasPermission(user, P.TICKETS_CLOSE),
    canComment: hasPermission(user, P.TICKETS_COMMENT),
    canDelete:
      hasPermission(user, P.TICKETS_DELETE) &&
      (!systemAdminOnlyDelete || isSystemAdmin),
  };
}

export function ticketMapUrl(ticket) {
  return safeExternalUrl(ticket?.customer?.gmapLink);
}
