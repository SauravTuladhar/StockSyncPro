import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { validateBody } from "../../utils/validate";
import { badRequest, notFound, unauthorized } from "../../utils/errors";
import { signCustomerToken, requireCustomerAuth } from "../../middleware/customerAuth";
import { generateResetToken, hashResetToken, RESET_TOKEN_TTL_MS } from "../../utils/password-reset";
import { sendPasswordResetEmail } from "../email/email.service";

export const customersRouter = Router();

// Same throttling shape as auth.routes.ts's loginLimiter, scoped to just these two
// credential-checking routes so it doesn't also clamp down on /me or address CRUD.
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again later." },
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1),
  phone: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const updateMeSchema = z.object({
  name: z.string().min(1).optional(),
  phone: z.string().optional(),
  password: z.string().min(6).optional(),
});

const forgotPasswordSchema = z.object({ email: z.string().email() });
const resetPasswordSchema = z.object({ token: z.string().min(1), password: z.string().min(6) });

const addressSchema = z.object({
  label: z.string().optional(),
  fullName: z.string().min(1),
  phone: z.string().optional(),
  address: z.string().min(1),
  isDefault: z.boolean().optional(),
});

const toCustomerDto = (c: { id: string; email: string; name: string; phone: string | null; createdAt: Date }) => ({
  id: c.id,
  email: c.email,
  name: c.name,
  phone: c.phone,
  createdAt: c.createdAt,
});

customersRouter.post("/register", credentialLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const { email, password, name, phone } = req.body;
    const existing = await prisma.customer.findUnique({ where: { email } });
    if (existing) return next(badRequest("An account with this email already exists"));

    const passwordHash = await bcrypt.hash(password, 10);
    const customer = await prisma.customer.create({ data: { email, name, phone, passwordHash } });

    const token = signCustomerToken({ id: customer.id, email: customer.email });
    res.status(201).json({ token, customer: toCustomerDto(customer) });
  } catch (err) {
    next(err);
  }
});

customersRouter.post("/login", credentialLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const customer = await prisma.customer.findUnique({ where: { email } });
    if (!customer) return next(unauthorized("Invalid email or password"));

    const valid = await bcrypt.compare(password, customer.passwordHash);
    if (!valid) return next(unauthorized("Invalid email or password"));

    const token = signCustomerToken({ id: customer.id, email: customer.email });
    res.json({ token, customer: toCustomerDto(customer) });
  } catch (err) {
    next(err);
  }
});

customersRouter.post("/forgot-password", credentialLimiter, validateBody(forgotPasswordSchema), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({ where: { email: req.body.email } });
    if (customer) {
      const { token, tokenHash } = generateResetToken();
      await prisma.customer.update({
        where: { id: customer.id },
        data: { resetTokenHash: tokenHash, resetTokenExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
      });
      try {
        await sendPasswordResetEmail(customer, token);
      } catch (err) {
        console.error("Failed to send password reset email", err);
      }
    }
    // Always the same response whether or not the email matched an account - otherwise this
    // endpoint becomes an email-enumeration oracle.
    res.json({ message: "If an account exists for that email, a reset link has been sent." });
  } catch (err) {
    next(err);
  }
});

customersRouter.post("/reset-password", credentialLimiter, validateBody(resetPasswordSchema), async (req, res, next) => {
  try {
    const tokenHash = hashResetToken(req.body.token);
    const customer = await prisma.customer.findUnique({ where: { resetTokenHash: tokenHash } });
    if (!customer || !customer.resetTokenExpiresAt || customer.resetTokenExpiresAt < new Date()) {
      return next(badRequest("Invalid or expired reset link"));
    }

    const passwordHash = await bcrypt.hash(req.body.password, 10);
    await prisma.customer.update({
      where: { id: customer.id },
      data: { passwordHash, resetTokenHash: null, resetTokenExpiresAt: null },
    });
    res.json({ message: "Password updated. You can now log in." });
  } catch (err) {
    next(err);
  }
});

customersRouter.get("/me", requireCustomerAuth, async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({ where: { id: req.customer!.id } });
    if (!customer) return next(unauthorized());
    res.json(toCustomerDto(customer));
  } catch (err) {
    next(err);
  }
});

customersRouter.put("/me", requireCustomerAuth, validateBody(updateMeSchema), async (req, res, next) => {
  try {
    const { password, ...rest } = req.body;
    const data: Record<string, unknown> = { ...rest };
    if (password) data.passwordHash = await bcrypt.hash(password, 10);

    const customer = await prisma.customer.update({ where: { id: req.customer!.id }, data });
    res.json(toCustomerDto(customer));
  } catch (err) {
    next(err);
  }
});

customersRouter.get("/me/addresses", requireCustomerAuth, async (req, res, next) => {
  try {
    const addresses = await prisma.customerAddress.findMany({
      where: { customerId: req.customer!.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    res.json(addresses);
  } catch (err) {
    next(err);
  }
});

customersRouter.post("/me/addresses", requireCustomerAuth, validateBody(addressSchema), async (req, res, next) => {
  try {
    const customerId = req.customer!.id;
    if (req.body.isDefault) {
      await prisma.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
    }
    const address = await prisma.customerAddress.create({ data: { ...req.body, customerId } });
    res.status(201).json(address);
  } catch (err) {
    next(err);
  }
});

customersRouter.put("/me/addresses/:id", requireCustomerAuth, validateBody(addressSchema.partial()), async (req, res, next) => {
  try {
    const customerId = req.customer!.id;
    const existing = await prisma.customerAddress.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.customerId !== customerId) return next(notFound("Address"));

    if (req.body.isDefault) {
      await prisma.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
    }
    const address = await prisma.customerAddress.update({ where: { id: req.params.id }, data: req.body });
    res.json(address);
  } catch (err) {
    next(err);
  }
});

customersRouter.delete("/me/addresses/:id", requireCustomerAuth, async (req, res, next) => {
  try {
    const existing = await prisma.customerAddress.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.customerId !== req.customer!.id) return next(notFound("Address"));

    await prisma.customerAddress.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

customersRouter.get("/me/orders", requireCustomerAuth, async (req, res, next) => {
  try {
    const orders = await prisma.order.findMany({
      where: { customerId: req.customer!.id },
      include: { items: { include: { product: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json(orders);
  } catch (err) {
    next(err);
  }
});
