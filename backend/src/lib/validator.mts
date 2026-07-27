import fs from "fs";
import { Request, Response, NextFunction } from "express";
import { ZodType, ZodError } from "zod";

declare global {
  namespace Express {
    interface Request {
      parsedQuery?: any;
      parsedParams?: any;
    }
  }
}

export const validate =
  <T,>(schema: ZodType<T>, source: "body" | "query" | "params" = "body") =>
  (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const input = req[source];
      const result = schema.parse(input);

      if (source === "body") {
        if (Array.isArray(result)) {
          req.body = result;
        } else {
          // Preserve only multer-injected relative paths set by upload middleware
          const body = req.body as Record<string, unknown>;
          const uploadFields: Record<string, unknown> = {};
          for (const key of [
            "proofPhotoUrls",
            "attachmentUrl",
            "attachmentFileName",
            "attachmentMimeType",
          ]) {
            if (body[key] !== undefined) uploadFields[key] = body[key];
          }
          req.body = {
            ...(result as Record<string, unknown>),
            ...uploadFields,
          };
        }
      } else if (source === "query") {
        req.parsedQuery = result as T;
      } else if (source === "params") {
        req.parsedParams = result as T;
      }

      next();
    } catch (error) {
      if (error instanceof ZodError) {
        if (req.file?.path) {
          fs.unlink(req.file.path, () => {});
        }
      }
      next(error);
    }
  };
