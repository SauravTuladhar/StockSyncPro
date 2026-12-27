import { sendEmail } from "../../lib/email";

interface OrderForEmail {
  orderNumber: string;
  customerName: string;
  email: string;
  total: unknown;
  items: { quantity: number; unitPrice: unknown; lineTotal: unknown; product: { name: string } }[];
}

interface CustomerForEmail {
  email: string;
  name: string;
}

export async function sendOrderConfirmationEmail(order: OrderForEmail): Promise<void> {
  const lines = order.items
    .map((i) => `${i.product.name} x${i.quantity} — ${Number(i.lineTotal).toFixed(2)}`)
    .join("\n");
  const linesHtml = order.items
    .map((i) => `<li>${i.product.name} x${i.quantity} — ${Number(i.lineTotal).toFixed(2)}</li>`)
    .join("");

  await sendEmail({
    to: order.email,
    subject: `Order confirmation — ${order.orderNumber}`,
    text: `Hi ${order.customerName},\n\nThanks for your order ${order.orderNumber}!\n\n${lines}\n\nTotal: ${Number(order.total).toFixed(2)}`,
    html: `<p>Hi ${order.customerName},</p><p>Thanks for your order <strong>${order.orderNumber}</strong>!</p><ul>${linesHtml}</ul><p>Total: ${Number(order.total).toFixed(2)}</p>`,
  });
}

export async function sendPasswordResetEmail(customer: CustomerForEmail, rawToken: string): Promise<void> {
  const storefrontUrl = process.env.STOREFRONT_URL ?? "http://localhost:5173";
  const resetUrl = `${storefrontUrl}/reset-password?token=${rawToken}`;

  await sendEmail({
    to: customer.email,
    subject: "Reset your password",
    text: `Hi ${customer.name},\n\nReset your password: ${resetUrl}\n\nThis link expires in 30 minutes. If you didn't request this, ignore this email.`,
    html: `<p>Hi ${customer.name},</p><p><a href="${resetUrl}">Reset your password</a></p><p>This link expires in 30 minutes. If you didn't request this, ignore this email.</p>`,
  });
}
