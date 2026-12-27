import { badRequest } from "./errors";

interface VariantAwareProduct {
  id: string;
  name: string;
}

// A product either tracks variants or it doesn't - there's no such thing as "optionally"
// specifying one. Call this once per checkout/sale line item, after looking up which
// products actually have at least one active variant.
export const assertVariantConsistency = (
  product: VariantAwareProduct,
  hasVariants: boolean,
  variantId: string | undefined
) => {
  if (hasVariants && !variantId) {
    throw badRequest(`${product.name} requires a variant to be selected`);
  }
  if (!hasVariants && variantId) {
    throw badRequest(`${product.name} does not have variants`);
  }
};
