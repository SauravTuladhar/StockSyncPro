import crypto from "crypto";

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

// The raw token goes in the emailed link; only its hash is ever stored, so a DB read (or
// backup leak) can't be used to reset a customer's password directly.
export const generateResetToken = () => {
  const token = crypto.randomBytes(32).toString("hex");
  return { token, tokenHash: hashResetToken(token) };
};

export const hashResetToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
