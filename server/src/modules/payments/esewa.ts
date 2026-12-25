import crypto from "crypto";

/**
 * eSewa ePay v2 integration. Endpoints/field names/signature algorithm verified against
 * eSewa's own published test credentials and a maintained open-source SDK (remotemerge/esewa-php-sdk),
 * not from memory, since getting a payment signature wrong is silently broken, not loudly broken.
 */

interface EsewaConfig {
  productCode: string;
  secretKey: string;
  formUrl: string;
  statusUrl: string;
  successUrl: string;
  failureUrl: string;
}

// Runs once per module load (i.e. once per cold start in a serverless deploy), not per-request,
// so a high-traffic endpoint can't spam the logs with this.
if (process.env.NODE_ENV === "production" && (!process.env.ESEWA_MERCHANT_CODE || !process.env.ESEWA_SECRET_KEY)) {
  console.warn(
    "[esewa] WARNING: running in production with eSewa TEST/UAT credentials (ESEWA_MERCHANT_CODE/ESEWA_SECRET_KEY not set). Real customer payments are going to eSewa's test environment, not production. Set real merchant credentials before going live."
  );
}

const getConfig = (): EsewaConfig => {
  const serverUrl = process.env.SERVER_PUBLIC_URL ?? "http://localhost:4000";
  return {
    productCode: process.env.ESEWA_MERCHANT_CODE ?? "EPAYTEST",
    // eSewa's own published fixed test-environment secret - not a real secret.
    secretKey: process.env.ESEWA_SECRET_KEY ?? "8gBm/:&EnhH.1/q",
    formUrl: process.env.ESEWA_FORM_URL ?? "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
    statusUrl: process.env.ESEWA_STATUS_URL ?? "https://rc.esewa.com.np/api/epay/transaction/status/",
    successUrl: `${serverUrl}/api/public/payments/esewa/success`,
    failureUrl: `${serverUrl}/api/public/payments/esewa/failure`,
  };
};

const sign = (message: string, secretKey: string) => crypto.createHmac("sha256", secretKey).update(message).digest("base64");

export interface EsewaPaymentRequest {
  amount: number;
  transactionUuid: string;
  taxAmount?: number;
  serviceCharge?: number;
  deliveryCharge?: number;
}

export const buildEsewaPayment = ({ amount, transactionUuid, taxAmount = 0, serviceCharge = 0, deliveryCharge = 0 }: EsewaPaymentRequest) => {
  const config = getConfig();
  const totalAmount = amount + taxAmount + serviceCharge + deliveryCharge;
  const signedFieldNames = "total_amount,transaction_uuid,product_code";
  const message = `total_amount=${totalAmount},transaction_uuid=${transactionUuid},product_code=${config.productCode}`;
  const signature = sign(message, config.secretKey);

  return {
    formUrl: config.formUrl,
    fields: {
      amount: String(amount),
      tax_amount: String(taxAmount),
      total_amount: String(totalAmount),
      transaction_uuid: transactionUuid,
      product_code: config.productCode,
      product_service_charge: String(serviceCharge),
      product_delivery_charge: String(deliveryCharge),
      success_url: config.successUrl,
      failure_url: config.failureUrl,
      signed_field_names: signedFieldNames,
      signature,
    },
  };
};

// Fields eSewa must sign in a callback. The customer can read the checkout request's signature
// straight out of the form, so requiring these stops that signature being replayed as a fake result.
const RESPONSE_REQUIRED_SIGNED_FIELDS = ["transaction_code", "status", "total_amount", "transaction_uuid", "product_code"];

export interface EsewaCallbackPayload {
  transaction_code: string;
  status: string;
  total_amount: string;
  transaction_uuid: string;
  product_code: string;
  [key: string]: unknown;
}

/** Verifies the base64 `data` query param eSewa sends to success_url. Returns null on any failure. */
export const verifyEsewaCallback = (encodedData: string): EsewaCallbackPayload | null => {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(Buffer.from(encodedData, "base64").toString("utf-8"));
  } catch {
    return null;
  }
  if (typeof payload !== "object" || payload === null) return null;

  const { signed_field_names: signedFieldNames, signature } = payload;
  if (typeof signedFieldNames !== "string" || typeof signature !== "string") return null;

  const signedFields = signedFieldNames.split(",");
  if (signedFields.some((f) => f === "")) return null;

  const missingRequired = RESPONSE_REQUIRED_SIGNED_FIELDS.filter((f) => !signedFields.includes(f));
  if (missingRequired.length > 0) return null;

  const pairs: string[] = [];
  for (const field of signedFields) {
    const value = payload[field];
    if (value === undefined || value === null || typeof value === "object") return null;
    pairs.push(`${field}=${value}`);
  }

  const config = getConfig();
  const expectedSignature = sign(pairs.join(","), config.secretKey);

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSignature);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  if (payload.product_code !== config.productCode) return null;

  return payload as EsewaCallbackPayload;
};

/** Compares two money amounts as integer paisa, tolerant of eSewa's "1,000.0"-style formatting. */
export const amountsMatch = (a: string | number, b: string | number) => {
  const toPaisa = (v: string | number) => Math.round(Number(String(v).replace(/,/g, "")) * 100);
  return toPaisa(a) === toPaisa(b);
};

/** Server-to-server status confirmation - required before trusting any callback, per eSewa's own guidance. */
export const checkEsewaStatus = async (
  transactionUuid: string,
  totalAmount: number
): Promise<{ status: string; [key: string]: unknown } | null> => {
  const config = getConfig();
  const url = `${config.statusUrl}?product_code=${encodeURIComponent(config.productCode)}&total_amount=${encodeURIComponent(String(totalAmount))}&transaction_uuid=${encodeURIComponent(transactionUuid)}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data !== "object" || data === null) return null;
    return data as { status: string; [key: string]: unknown };
  } catch {
    return null;
  }
};
