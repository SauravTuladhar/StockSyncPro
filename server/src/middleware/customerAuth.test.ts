import { describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import { signToken } from "./auth";
import { signCustomerToken, requireCustomerAuth, attachCustomerIfPresent } from "./customerAuth";

// The one security property this whole module exists for: a staff JWT and a customer JWT
// must never be interchangeable, even though both are signed with the same JWT_SECRET
// (test.env in vitest.config.ts sets a deterministic one for this test). If a staff token
// were ever accepted here, a leaked/forged staff token could be replayed against customer-only
// routes (and vice versa for requireAuth, covered separately).
const run = (header?: string) =>
  new Promise<{ status: "next" | "error"; err?: unknown; req: Record<string, unknown> }>((resolve) => {
    const req = { headers: { authorization: header } } as unknown as Record<string, unknown>;
    const next = vi.fn((err?: unknown) => resolve({ status: err ? "error" : "next", err, req }));
    requireCustomerAuth(req as never, {} as never, next as never);
  });

describe("requireCustomerAuth", () => {
  it("accepts a valid customer token and attaches req.customer", async () => {
    const token = signCustomerToken({ id: "cust-1", email: "jane@example.com" });
    const { status, req } = await run(`Bearer ${token}`);

    expect(status).toBe("next");
    expect(req.customer).toEqual(
      expect.objectContaining({ kind: "customer", id: "cust-1", email: "jane@example.com" })
    );
  });

  it("rejects a staff token even though it's signed with the same secret", async () => {
    const staffToken = signToken({ id: "user-1", role: Role.ADMIN, email: "admin@example.com" });
    const { status, err } = await run(`Bearer ${staffToken}`);

    expect(status).toBe("error");
    expect((err as { status?: number }).status).toBe(401);
  });

  it("rejects a missing bearer header", async () => {
    const { status, err } = await run(undefined);
    expect(status).toBe("error");
    expect((err as { status?: number }).status).toBe(401);
  });

  it("rejects a malformed token", async () => {
    const { status } = await run("Bearer not-a-real-jwt");
    expect(status).toBe("error");
  });
});

// attachCustomerIfPresent is used on the checkout route specifically so guest checkout never
// fails - it must still apply the exact same kind:"customer" discriminant as requireCustomerAuth,
// just without ever calling next(err). A staff token slipping through here would silently attach
// the wrong customerId to someone's order instead of merely 401ing a protected route.
const runOptional = (header?: string) =>
  new Promise<{ req: Record<string, unknown> }>((resolve) => {
    const req = { headers: { authorization: header } } as unknown as Record<string, unknown>;
    const next = vi.fn(() => resolve({ req }));
    attachCustomerIfPresent(req as never, {} as never, next as never);
  });

describe("attachCustomerIfPresent", () => {
  it("attaches req.customer for a valid customer token", async () => {
    const token = signCustomerToken({ id: "cust-1", email: "jane@example.com" });
    const { req } = await runOptional(`Bearer ${token}`);
    expect(req.customer).toEqual(expect.objectContaining({ kind: "customer", id: "cust-1" }));
  });

  it("never sets req.customer for a staff token, and still calls next() (guest path)", async () => {
    const staffToken = signToken({ id: "user-1", role: Role.ADMIN, email: "admin@example.com" });
    const { req } = await runOptional(`Bearer ${staffToken}`);
    expect(req.customer).toBeUndefined();
  });

  it("proceeds as guest with no Authorization header", async () => {
    const { req } = await runOptional(undefined);
    expect(req.customer).toBeUndefined();
  });

  it("proceeds as guest with a malformed token instead of erroring", async () => {
    const { req } = await runOptional("Bearer not-a-real-jwt");
    expect(req.customer).toBeUndefined();
  });
});
