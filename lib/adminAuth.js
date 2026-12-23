import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

const COOKIE_NAME = "wela_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;

function constantTimeEqual(left, right) {
  const a = createHash("sha256").update(String(left ?? "")).digest();
  const b = createHash("sha256").update(String(right ?? "")).digest();
  return timingSafeEqual(a, b);
}

function getCookie(request, name) {
  const cookieHeader = request.headers?.cookie || "";
  const prefix = `${name}=`;
  const item = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  if (!item) return null;
  try {
    return decodeURIComponent(item.slice(prefix.length));
  } catch {
    return null;
  }
}

function sign(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function verifyAdminRequest(request) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const token = getCookie(request, COOKIE_NAME);
  if (!secret || !token) return false;

  const separator = token.lastIndexOf(".");
  if (separator <= 0) return false;
  const payload = token.slice(0, separator);
  const receivedSignature = token.slice(separator + 1);
  if (!constantTimeEqual(receivedSignature, sign(payload, secret))) return false;

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return session.sub === "admin" && Number(session.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function requireAdmin(request, response) {
  if (verifyAdminRequest(request)) return true;
  response.status(401).json({ success: false, message: "กรุณาเข้าสู่ระบบแอดมินอีกครั้ง" });
  return false;
}

export function setAdminSession(response) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) throw new Error("ADMIN_SESSION_SECRET is not configured.");

  const session = {
    sub: "admin",
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    nonce: randomBytes(12).toString("base64url"),
  };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const token = `${payload}.${sign(payload, secret)}`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure}`,
  );
}

export function clearAdminSession(response) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  );
}

export function adminCredentialsMatch(username, password) {
  const expectedUsername = process.env.ADMIN_USERNAME;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedUsername || !expectedPassword || !process.env.ADMIN_SESSION_SECRET) return false;
  return constantTimeEqual(username, expectedUsername) && constantTimeEqual(password, expectedPassword);
}
