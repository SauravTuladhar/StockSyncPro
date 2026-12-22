import { RequestHandler } from "express";
import { ZodSchema } from "zod";
import { badRequest } from "./errors";

export const validateBody = (schema: ZodSchema): RequestHandler => (req, _res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    return next(badRequest(result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")));
  }
  req.body = result.data;
  next();
};
