import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../../app";

// Same shape as sales.routes.test.ts: mock the Prisma singleton and stub the auth middleware
// so these tests exercise this route's own logic (registration/ownership checks), not real
// bcrypt hashing or JWT verification. vi.hoisted() because vi.mock() factories are hoisted
// above plain top-level consts.
const { prisma } = vi.hoisted(() => ({
  prisma: {
    customer: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    customerAddress: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    order: { findMany: vi.fn() },
  },
}));

vi.mock("../../lib/prisma", () => ({ prisma }));

const { sendPasswordResetEmail } = vi.hoisted(() => ({ sendPasswordResetEmail: vi.fn() }));
vi.mock("../email/email.service", () => ({ sendPasswordResetEmail }));

// This file now sends well over 10 requests through credentialLimiter-gated routes (register,
// login, forgot-password, reset-password combined) - more than its 10-per-15-minutes cap, which
// would start failing unrelated later tests with 429s. Rate limiting itself isn't this file's
// concern (these routes' own business logic is), so bypass it the same way auth is stubbed below.
vi.mock("express-rate-limit", () => ({
  rateLimit: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("bcryptjs", () => ({
  default: {
    hash: vi.fn(async (pw: string) => `hashed:${pw}`),
    compare: vi.fn(async (pw: string, hash: string) => hash === `hashed:${pw}`),
  },
}));

const CUSTOMER_ID = "6e400812-b14d-433c-9831-5dfb2107deab";
const OTHER_CUSTOMER_ID = "6a820d4b-ca5d-452f-88e4-291f28e88688";

vi.mock("../../middleware/customerAuth", async () => {
  const actual = await vi.importActual<typeof import("../../middleware/customerAuth")>("../../middleware/customerAuth");
  return {
    ...actual,
    requireCustomerAuth: (req: { customer?: unknown }, _res: unknown, next: () => void) => {
      req.customer = { kind: "customer", id: CUSTOMER_ID, email: "jane@example.com" };
      next();
    },
  };
});

describe("customers routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("POST /api/customers/register", () => {
    it("creates a customer and returns a token", async () => {
      prisma.customer.findUnique.mockResolvedValue(null);
      prisma.customer.create.mockResolvedValue({
        id: CUSTOMER_ID,
        email: "jane@example.com",
        name: "Jane",
        phone: null,
        createdAt: new Date(),
      });

      const res = await request(app)
        .post("/api/customers/register")
        .send({ email: "jane@example.com", password: "secret123", name: "Jane" });

      expect(res.status).toBe(201);
      expect(res.body.token).toBeTruthy();
      expect(res.body.customer.email).toBe("jane@example.com");
      expect(prisma.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ passwordHash: "hashed:secret123" }) })
      );
    });

    it("rejects a duplicate email", async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: "existing" });

      const res = await request(app)
        .post("/api/customers/register")
        .send({ email: "jane@example.com", password: "secret123", name: "Jane" });

      expect(res.status).toBe(400);
      expect(prisma.customer.create).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/customers/login", () => {
    it("logs in with correct credentials", async () => {
      prisma.customer.findUnique.mockResolvedValue({
        id: CUSTOMER_ID,
        email: "jane@example.com",
        name: "Jane",
        phone: null,
        passwordHash: "hashed:secret123",
        createdAt: new Date(),
      });

      const res = await request(app)
        .post("/api/customers/login")
        .send({ email: "jane@example.com", password: "secret123" });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeTruthy();
    });

    it("rejects a wrong password", async () => {
      prisma.customer.findUnique.mockResolvedValue({
        id: CUSTOMER_ID,
        email: "jane@example.com",
        passwordHash: "hashed:secret123",
      });

      const res = await request(app)
        .post("/api/customers/login")
        .send({ email: "jane@example.com", password: "wrong" });

      expect(res.status).toBe(401);
    });

    it("rejects an unknown email", async () => {
      prisma.customer.findUnique.mockResolvedValue(null);

      const res = await request(app)
        .post("/api/customers/login")
        .send({ email: "nobody@example.com", password: "secret123" });

      expect(res.status).toBe(401);
    });
  });

  describe("POST /api/customers/forgot-password", () => {
    it("returns the generic message and sends an email when the account exists", async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: CUSTOMER_ID, email: "jane@example.com", name: "Jane" });
      prisma.customer.update.mockResolvedValue({});

      const res = await request(app).post("/api/customers/forgot-password").send({ email: "jane@example.com" });

      expect(res.status).toBe(200);
      expect(res.body.message).toMatch(/if an account exists/i);
      expect(prisma.customer.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: CUSTOMER_ID },
          data: expect.objectContaining({ resetTokenHash: expect.any(String), resetTokenExpiresAt: expect.any(Date) }),
        })
      );
      expect(sendPasswordResetEmail).toHaveBeenCalled();
    });

    it("returns the same generic message for an unknown email, without touching the database", async () => {
      prisma.customer.findUnique.mockResolvedValue(null);

      const res = await request(app).post("/api/customers/forgot-password").send({ email: "nobody@example.com" });

      expect(res.status).toBe(200);
      expect(res.body.message).toMatch(/if an account exists/i);
      expect(prisma.customer.update).not.toHaveBeenCalled();
      expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it("still returns 200 even when sending the email fails", async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: CUSTOMER_ID, email: "jane@example.com", name: "Jane" });
      prisma.customer.update.mockResolvedValue({});
      sendPasswordResetEmail.mockRejectedValueOnce(new Error("provider down"));

      const res = await request(app).post("/api/customers/forgot-password").send({ email: "jane@example.com" });

      expect(res.status).toBe(200);
    });
  });

  describe("POST /api/customers/reset-password", () => {
    it("rejects a token that doesn't match any customer", async () => {
      prisma.customer.findUnique.mockResolvedValue(null);

      const res = await request(app).post("/api/customers/reset-password").send({ token: "bogus", password: "newpass123" });

      expect(res.status).toBe(400);
      expect(prisma.customer.update).not.toHaveBeenCalled();
    });

    it("rejects an expired token", async () => {
      prisma.customer.findUnique.mockResolvedValue({
        id: CUSTOMER_ID,
        resetTokenHash: "some-hash",
        resetTokenExpiresAt: new Date(Date.now() - 1000),
      });

      const res = await request(app).post("/api/customers/reset-password").send({ token: "sometoken", password: "newpass123" });

      expect(res.status).toBe(400);
      expect(prisma.customer.update).not.toHaveBeenCalled();
    });

    it("updates the password and clears the reset token on success", async () => {
      prisma.customer.findUnique.mockResolvedValue({
        id: CUSTOMER_ID,
        resetTokenHash: "some-hash",
        resetTokenExpiresAt: new Date(Date.now() + 1000 * 60),
      });
      prisma.customer.update.mockResolvedValue({});

      const res = await request(app).post("/api/customers/reset-password").send({ token: "sometoken", password: "newpass123" });

      expect(res.status).toBe(200);
      expect(prisma.customer.update).toHaveBeenCalledWith({
        where: { id: CUSTOMER_ID },
        data: { passwordHash: "hashed:newpass123", resetTokenHash: null, resetTokenExpiresAt: null },
      });
    });
  });

  describe("GET /api/customers/me", () => {
    it("returns the authenticated customer", async () => {
      prisma.customer.findUnique.mockResolvedValue({
        id: CUSTOMER_ID,
        email: "jane@example.com",
        name: "Jane",
        phone: null,
        createdAt: new Date(),
      });

      const res = await request(app).get("/api/customers/me").set("Authorization", "Bearer x");

      expect(res.status).toBe(200);
      expect(prisma.customer.findUnique).toHaveBeenCalledWith({ where: { id: CUSTOMER_ID } });
    });
  });

  describe("address ownership", () => {
    it("404s updating an address that belongs to a different customer", async () => {
      prisma.customerAddress.findUnique.mockResolvedValue({ id: "addr-1", customerId: OTHER_CUSTOMER_ID });

      const res = await request(app)
        .put("/api/customers/me/addresses/addr-1")
        .set("Authorization", "Bearer x")
        .send({ fullName: "Jane", address: "123 Main St" });

      expect(res.status).toBe(404);
      expect(prisma.customerAddress.update).not.toHaveBeenCalled();
    });

    it("404s deleting an address that belongs to a different customer", async () => {
      prisma.customerAddress.findUnique.mockResolvedValue({ id: "addr-1", customerId: OTHER_CUSTOMER_ID });

      const res = await request(app).delete("/api/customers/me/addresses/addr-1").set("Authorization", "Bearer x");

      expect(res.status).toBe(404);
      expect(prisma.customerAddress.delete).not.toHaveBeenCalled();
    });

    it("creates an address for the authenticated customer and unsets other defaults when isDefault is set", async () => {
      prisma.customerAddress.create.mockResolvedValue({ id: "addr-2", customerId: CUSTOMER_ID });

      const res = await request(app)
        .post("/api/customers/me/addresses")
        .set("Authorization", "Bearer x")
        .send({ fullName: "Jane", address: "123 Main St", isDefault: true });

      expect(res.status).toBe(201);
      expect(prisma.customerAddress.updateMany).toHaveBeenCalledWith({
        where: { customerId: CUSTOMER_ID },
        data: { isDefault: false },
      });
      expect(prisma.customerAddress.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ customerId: CUSTOMER_ID }) })
      );
    });
  });

  describe("GET /api/customers/me/orders", () => {
    it("only queries orders for the authenticated customer", async () => {
      prisma.order.findMany.mockResolvedValue([]);

      const res = await request(app).get("/api/customers/me/orders").set("Authorization", "Bearer x");

      expect(res.status).toBe(200);
      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { customerId: CUSTOMER_ID } })
      );
    });
  });
});
