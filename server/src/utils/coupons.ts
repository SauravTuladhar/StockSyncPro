import { Coupon, CouponType } from "@prisma/client";

// Shared by the checkout-preview endpoint (GET/POST /public/coupons/validate) and the
// actual redemption inside POST /orders's transaction, so the discount a shopper is shown
// before placing the order is exactly what gets charged - no drift between preview and charge.
export const computeCouponDiscount = (coupon: Pick<Coupon, "type" | "value">, subtotal: number): number => {
  const value = Number(coupon.value);
  const raw = coupon.type === CouponType.PERCENT ? subtotal * (value / 100) : value;
  return Math.min(Math.round(raw * 100) / 100, subtotal);
};

// Returns a user-facing reason the coupon can't be used right now, or null if it's valid.
// Does not check/consume usage count - that's done atomically at redemption time via
// tx.coupon.updateMany, the same pattern as the stock overselling guard.
export const validateCouponForOrder = (
  coupon: Pick<Coupon, "isActive" | "expiresAt" | "minOrderTotal" | "maxUses" | "usedCount">,
  subtotal: number
): string | null => {
  if (!coupon.isActive) return "This coupon is no longer active";
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) return "This coupon has expired";
  if (coupon.minOrderTotal && subtotal < Number(coupon.minOrderTotal)) {
    return `This coupon requires a minimum order of ${Number(coupon.minOrderTotal).toFixed(2)}`;
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) return "This coupon has reached its usage limit";
  return null;
};
