import { createHmac, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const TOKEN_LIFETIME_SECONDS = 60 * 60 * 12;

function getSecret() {
  return process.env.EMAIL_AUTH_SECRET || process.env.ADMIN_SESSION_SECRET || "";
}

function sign(value, secret) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export async function verifyEmailPassword(password, encodedHash) {
  if (typeof password !== "string" || typeof encodedHash !== "string") return false;
  const [scheme, n, r, p, salt, expectedHex] = encodedHash.split("$");
  if (scheme !== "scrypt" || n !== "16384" || r !== "8" || p !== "1"
      || !/^[0-9a-f]{32}$/i.test(salt || "") || !/^[0-9a-f]{128}$/i.test(expectedHex || "")) return false;
  const actual = await scrypt(password, Buffer.from(salt, "hex"), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const expected = Buffer.from(expectedHex, "hex");
  return timingSafeEqual(actual, expected);
}

export function createEmailAccessToken(user) {
  const secret = getSecret();
  if (secret.length < 32) throw new Error("EMAIL_AUTH_SECRET must contain at least 32 characters");
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    provider: "email",
    sub: user.email,
    email: user.email,
    name: user.display_name,
    email_verified: user.email_verified === true,
    iat: now,
    exp: now + TOKEN_LIFETIME_SECONDS,
  })).toString("base64url");
  const message = `wela1.${payload}`;
  return `${message}.${sign(message, secret)}`;
}

export function verifyEmailAccessToken(token) {
  const secret = getSecret();
  if (secret.length < 32 || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "wela1") return null;
  const message = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(sign(message, secret));
  const received = Buffer.from(parts[2]);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (payload.provider !== "email" || !payload.sub || !payload.email
        || !Number.isFinite(payload.exp) || payload.exp <= now) return null;
    return {
      provider: "email",
      providerUserId: String(payload.sub),
      email: payload.email,
      displayName: payload.name || null,
      pictureUrl: null,
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}
