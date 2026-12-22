import { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { Role } from "@prisma/client";
import { unauthorized, forbidden } from "../utils/errors";

export interface AuthUser {
  id: string;
  role: Role;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const JWT_SECRET = process.env.JWT_SECRET as string;

export const signToken = (user: AuthUser) => jwt.sign(user, JWT_SECRET, { expiresIn: "12h" });

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return next(unauthorized("Missing bearer token"));
  }
  try {
    const payload = jwt.verify(header.slice("Bearer ".length), JWT_SECRET) as AuthUser;
    req.user = payload;
    next();
  } catch {
    next(unauthorized("Invalid or expired token"));
  }
};

export const requireRole = (...roles: Role[]): RequestHandler => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden(`Requires role: ${roles.join(" or ")}`));
  next();
};
