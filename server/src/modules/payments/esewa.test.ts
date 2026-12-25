import crypto from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { amountsMatch, buildEsewaPayment, checkEsewaStatus, verifyEsewaCallback } from "./esewa";

// esewa.ts falls back to eSewa's own published fixed test-environment credentials when
// ESEWA_MERCHANT_CODE / ESEWA_SECRET_KEY aren't set. Force that fallback explicitly so these
// tests are deterministic regardless of what the ambient shell/.env happens to export.
const PRODUCT_CODE = "EPAYTEST";
const SECRET_KEY = "8gBm/:&EnhH.1/q";
const sign = (message: string) => crypto.createHmac("sha256", SECRET_KEY).update(message).digest("base64");

const ENV_KEYS = ["ESEWA_MERCHANT_CODE", "ESEWA_SECRET_KEY", "ESEWA_FORM_URL", "ESEWA_STATUS_URL", "SERVER_PUBLIC_URL"] as const;
let savedEnv: Record<string, string | undefined>;

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("buildEsewaPayment", () => {
  it("sums amount + tax + service + delivery charges into total_amount", () => {
    const { fields } = buildEsewaPayment({
      amount: 1000,
      transactionUuid: "TXN-ABC-123",
      taxAmount: 130,
      serviceCharge: 20,
      deliveryCharge: 50,
    });

    expect(fields.amount).toBe("1000");
    expect(fields.tax_amount).toBe("130");
    expect(fields.total_amount).toBe("1200");
  });

  it("defaults tax/service/delivery charges to zero when omitted", () => {
    const { fields } = buildEsewaPayment({ amount: 500, transactionUuid: "TXN-XYZ" });

    expect(fields.total_amount).toBe("500");
    expect(fields.tax_amount).toBe("0");
    expect(fields.product_service_charge).toBe("0");
    expect(fields.product_delivery_charge).toBe("0");
  });

  it("signs exactly total_amount,transaction_uuid,product_code, matching signed_field_names", () => {
    const { fields } = buildEsewaPayment({ amount: 1000, transactionUuid: "TXN-SIGNED", taxAmount: 0 });

    expect(fields.signed_field_names).toBe("total_amount,transaction_uuid,product_code");
    const expectedMessage = `total_amount=1000,transaction_uuid=TXN-SIGNED,product_code=${PRODUCT_CODE}`;
    expect(fields.signature).toBe(sign(expectedMessage));
  });

  it("produces a different signature when the amount changes (catches a stuck/hard-coded signature)", () => {
    const a = buildEsewaPayment({ amount: 1000, transactionUuid: "TXN-SAME" });
    const b = buildEsewaPayment({ amount: 2000, transactionUuid: "TXN-SAME" });
    expect(a.fields.signature).not.toBe(b.fields.signature);
  });

  it("uses the configured product code and form URL", () => {
    process.env.ESEWA_MERCHANT_CODE = "MYMERCHANT";
    process.env.ESEWA_FORM_URL = "https://esewa.example/form";

    const { formUrl, fields } = buildEsewaPayment({ amount: 100, transactionUuid: "TXN-1" });

    expect(formUrl).toBe("https://esewa.example/form");
    expect(fields.product_code).toBe("MYMERCHANT");
  });
});

const validCallbackPayload = (overrides: Record<string, unknown> = {}) => {
  const base = {
    transaction_code: "ABC123",
    status: "COMPLETE",
    total_amount: "1,000.0",
    transaction_uuid: "TXN-1",
    product_code: PRODUCT_CODE,
    ...overrides,
  };
  const signedFieldNames = "transaction_code,status,total_amount,transaction_uuid,product_code";
  const message = ["transaction_code", "status", "total_amount", "transaction_uuid", "product_code"]
    .map((f) => `${f}=${(base as Record<string, unknown>)[f]}`)
    .join(",");
  const payload = { ...base, signed_field_names: signedFieldNames, signature: sign(message) };
  return Buffer.from(JSON.stringify(payload)).toString("base64");
};

describe("verifyEsewaCallback", () => {
  it("accepts a correctly signed callback and returns its payload", () => {
    const result = verifyEsewaCallback(validCallbackPayload());
    expect(result).toMatchObject({ status: "COMPLETE", transaction_uuid: "TXN-1", product_code: PRODUCT_CODE });
  });

  it("rejects a callback whose signature was tampered with (e.g. the customer replaying/editing the signed form fields)", () => {
    const encoded = validCallbackPayload();
    const tampered = JSON.parse(Buffer.from(encoded, "base64").toString("utf-8"));
    tampered.total_amount = "999999.0"; // changed after signing
    const result = verifyEsewaCallback(Buffer.from(JSON.stringify(tampered)).toString("base64"));
    expect(result).toBeNull();
  });

  it("rejects a callback missing a required signed field", () => {
    const encoded = Buffer.from(
      JSON.stringify({
        transaction_code: "ABC123",
        status: "COMPLETE",
        total_amount: "1000",
        transaction_uuid: "TXN-1",
        product_code: PRODUCT_CODE,
        signed_field_names: "status,total_amount,transaction_uuid,product_code", // missing transaction_code
        signature: sign("status=COMPLETE,total_amount=1000,transaction_uuid=TXN-1,product_code=" + PRODUCT_CODE),
      })
    ).toString("base64");
    expect(verifyEsewaCallback(encoded)).toBeNull();
  });

  it("rejects malformed base64/JSON", () => {
    expect(verifyEsewaCallback("not-valid-base64-json")).toBeNull();
  });

  it("rejects a mismatched product code", () => {
    expect(verifyEsewaCallback(validCallbackPayload({ product_code: "SOME-OTHER-MERCHANT" }))).toBeNull();
  });

  it("rejects an empty entry in signed_field_names", () => {
    const payload = {
      transaction_code: "ABC123",
      status: "COMPLETE",
      total_amount: "1000",
      transaction_uuid: "TXN-1",
      product_code: PRODUCT_CODE,
      signed_field_names: "transaction_code,status,total_amount,transaction_uuid,product_code,",
      signature: "irrelevant",
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64");
    expect(verifyEsewaCallback(encoded)).toBeNull();
  });
});

describe("amountsMatch", () => {
  it("matches equal numeric amounts", () => {
    expect(amountsMatch(1000, 1000)).toBe(true);
  });

  it("is tolerant of eSewa's comma-thousands/decimal formatting", () => {
    expect(amountsMatch("1,000.0", 1000)).toBe(true);
    expect(amountsMatch("1,234.50", 1234.5)).toBe(true);
  });

  it("rejects amounts that differ even slightly", () => {
    expect(amountsMatch("1000.01", 1000)).toBe(false);
  });
});

describe("production test-credentials warning", () => {
  const savedNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedNodeEnv;
  });

  it("warns exactly once when NODE_ENV=production and eSewa credentials are unset", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.ESEWA_MERCHANT_CODE;
    delete process.env.ESEWA_SECRET_KEY;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    vi.resetModules();
    await import("./esewa");

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain("[esewa] WARNING");
    expect(warnSpy.mock.calls[0][0]).toContain("TEST/UAT credentials");
  });

  it("does not warn when NODE_ENV=production and both eSewa credentials are set", async () => {
    process.env.NODE_ENV = "production";
    process.env.ESEWA_MERCHANT_CODE = "REALMERCHANT";
    process.env.ESEWA_SECRET_KEY = "real-secret";
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    vi.resetModules();
    await import("./esewa");

    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("does not warn when NODE_ENV is not production, even with credentials unset", async () => {
    process.env.NODE_ENV = "development";
    delete process.env.ESEWA_MERCHANT_CODE;
    delete process.env.ESEWA_SECRET_KEY;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    vi.resetModules();
    await import("./esewa");

    expect(warnSpy).not.toHaveBeenCalled();
  });
});

describe("checkEsewaStatus", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the parsed status payload on a successful response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "COMPLETE", ref_id: "REF1" }) })
    );
    const result = await checkEsewaStatus("TXN-1", 1000);
    expect(result).toEqual({ status: "COMPLETE", ref_id: "REF1" });
  });

  it("returns null when eSewa responds with a non-OK status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
    const result = await checkEsewaStatus("TXN-1", 1000);
    expect(result).toBeNull();
  });

  it("returns null instead of throwing when the network call fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    const result = await checkEsewaStatus("TXN-1", 1000);
    expect(result).toBeNull();
  });
});
