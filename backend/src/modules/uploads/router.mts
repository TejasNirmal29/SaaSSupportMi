// src/modules/uploads/router.mts
import { Router } from "express";
import fs from "fs";
import path from "path";
import authMiddleware, {
  requireRole,
  requirePermission,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { BASE_DIR } from "@/middlewares/upload.mts";
import mime from "mime-types";
import { prisma } from "@/lib/prisma.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";

const router = Router();

const TYPE_PATH_MAP: Record<string, string> = {
  proof: path.join("tickets", "proofs"),
  attachment: path.join("tickets", "attachments"),
  gst: path.join("customers", "gst"),
  invoice: path.join("warranties", "invoices"),
  expense: path.join("expenses", "receipts"),
  receipt: path.join("expenses", "receipts"),
} as const;

function _findFileByNameRecursive(
  rootDir: string,
  fileName: string,
): string | null {
  if (!fs.existsSync(rootDir)) return null;

  const stack: string[] = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;

    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
        continue;
      }

      if (entry.isFile() && entry.name === fileName) {
        return fullPath;
      }
    }
  }

  return null;
}

/** Ensure proof file is referenced by a ticket in the caller's org. */
async function assertProofOwnedByOrg(
  fileName: string,
  organizationId: string,
): Promise<void> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM tickets
    WHERE "organizationId" = ${organizationId}
      AND EXISTS (
        SELECT 1
        FROM unnest("proofPhotoUrls") AS url
        WHERE url LIKE ${"%" + fileName}
      )
    LIMIT 1
  `;
  if (rows.length === 0) {
    throw new AppError("File not found", 404);
  }
}

router.get(
  "/:type/:filename",
  authMiddleware,
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_ATTACHMENT),
  async (req, res, next) => {
    try {
      const type = req.params.type as string;
      const relativeDir = TYPE_PATH_MAP[type];

      if (!relativeDir) {
        throw new AppError(
          "Invalid type. Use 'gst', 'proof', 'attachment', 'invoice', 'expense', or 'receipt'.",
          400,
        );
      }

      const organizationId = requireOrganizationId(
        (req as AuthRequest).user.organizationId,
      );

      const fileName = path.basename(req.params.filename as string);
      if (!fileName || fileName !== req.params.filename) {
        throw new AppError("Invalid filename", 400);
      }

      if (type !== "proof" && type !== "attachment") {
        throw new AppError("File not found", 404);
      }

      if (type === "proof") {
        await assertProofOwnedByOrg(fileName, organizationId);
      }

      if (type === "attachment") {
        const owned = await prisma.ticketAttachment.findFirst({
          where: {
            fileUrl: { contains: fileName },
            ticket: { organizationId },
          },
          select: { id: true },
        });
        if (!owned) {
          throw new AppError("File not found", 404);
        }
      }

      const rootCandidates = [
        path.join(BASE_DIR, "orgs", organizationId, relativeDir),
        path.join(BASE_DIR, relativeDir),
      ];

      let filePath: string | null = null;
      for (const rootDir of rootCandidates) {
        if (!rootDir.startsWith(BASE_DIR + path.sep)) continue;
        const candidate = path.join(rootDir, fileName);
        if (
          candidate.startsWith(BASE_DIR + path.sep) &&
          fs.existsSync(candidate)
        ) {
          filePath = candidate;
          break;
        }
        const resolved = _findFileByNameRecursive(rootDir, fileName);
        if (resolved && resolved.startsWith(BASE_DIR + path.sep)) {
          filePath = resolved;
          break;
        }
      }

      if (!filePath) {
        throw new AppError("File not found", 404);
      }

      const contentType = mime.lookup(filePath) || "application/octet-stream";
      res.setHeader("Content-Type", contentType);

      if (contentType.startsWith("image/") || contentType === "application/pdf") {
        res.setHeader("Content-Disposition", "inline");
      } else {
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${fileName}"`,
        );
      }

      res.sendFile(filePath);
    } catch (error) {
      next(error);
    }
  },
);

export default router;
