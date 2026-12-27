import { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { unauthorized } from "../utils/errors";

// Deliberately separate from middleware/auth.ts's staff AuthUser/signToken/requireAuth.
// A customer token and a staff token must never be interchangeable: the `kind` field is
// checked on every verify so a forged/leaked token of one kind is rejected by the other's
// middleware, even though both are signed with the same JWT_SECRET.
export interface CustomerAuthUser {
  kind: "customer";
  id: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      customer?: CustomerAuthUser;
    }
  }
}

const JWT_SECRET = process.env.JWT_SECRET as string;

export const signCustomerToken = (customer: Omit<CustomerAuthUser, "kind">) =>
  jwt.sign({ ...customer, kind: "customer" } satisfies CustomerAuthUser, JWT_SECRET, { expiresIn: "30d" });

export const requireCustomerAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return next(unauthorized("Missing bearer token"));
  }
  try {
    const payload = jwt.verify(header.slice("Bearer ".length), JWT_SECRET) as Partial<CustomerAuthUser>;
    if (payload.kind !== "customer") {
      return next(unauthorized("Invalid or expired token"));
    }
    req.customer = payload as CustomerAuthUser;
    next();
  } catch {
    next(unauthorized("Invalid or expired token"));
  }
};

// Optional variant: attaches req.customer when a valid customer token is present, but never
// rejects the request - used by checkout so guest checkout keeps working unauthenticated while
// a logged-in customer's order still gets linked via customerId.
export const attachCustomerIfPresent: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next();
  try {
    const payload = jwt.verify(header.slice("Bearer ".length), JWT_SECRET) as Partial<CustomerAuthUser>;
    if (payload.kind === "customer") {
      req.customer = payload as CustomerAuthUser;
    }
  } catch {
    // Invalid/expired token on an optional-auth route: proceed as guest rather than failing.
  }
  next();
};
