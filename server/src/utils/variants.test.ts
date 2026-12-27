import { describe, expect, it } from "vitest";
import { assertVariantConsistency } from "./variants";

const product = { id: "p1", name: "T-Shirt" };

describe("assertVariantConsistency", () => {
  it("allows a variant-less product with no variantId", () => {
    expect(() => assertVariantConsistency(product, false, undefined)).not.toThrow();
  });

  it("allows a variant-tracked product with a variantId", () => {
    expect(() => assertVariantConsistency(product, true, "v1")).not.toThrow();
  });

  it("rejects a variant-tracked product with no variantId", () => {
    expect(() => assertVariantConsistency(product, true, undefined)).toThrow(/requires a variant/);
  });

  it("rejects a variant-less product given a variantId", () => {
    expect(() => assertVariantConsistency(product, false, "v1")).toThrow(/does not have variants/);
  });
});
