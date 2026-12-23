import { getPool } from "../../../lib/db";
import { createEmailAccessToken, verifyEmailPassword } from "../../../lib/emailAuth";

const attempts = new Map();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;

function requestKey(request, email) {
  const forwarded = request.headers["x-forwarded-for"];
  const ip = Array.isArray(forwarded) ? forwarded[0] : String(forwarded || request.socket?.remoteAddress || "unknown").split(",")[0].trim();
  return `${ip}:${email}`;
}

function fail(response, status, message) {
  response.status(status).json({ success: false, message });
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    fail(response, 405, "Method not allowed");
    return;
  }

  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const password = typeof request.body?.password === "string" ? request.body.password : "";
  if (!email || email.length > 320 || !/^\S+@\S+\.\S+$/.test(email) || !password || password.length > 256) {
    fail(response, 400, "กรุณากรอกอีเมลและรหัสผ่านให้ถูกต้อง");
    return;
  }

  const key = requestKey(request, email);
  const now = Date.now();
  const previous = attempts.get(key);
  if (previous && now - previous.startedAt < WINDOW_MS && previous.count >= MAX_ATTEMPTS) {
    fail(response, 429, "ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่");
    return;
  }
  if (!previous || now - previous.startedAt >= WINDOW_MS) attempts.set(key, { startedAt: now, count: 0 });

  try {
    const { rows } = await getPool().query(`
      SELECT ea.email, ea.password_hash, ea.email_verified, c.id AS customer_id, c.display_name
      FROM email_accounts ea
      JOIN customers c ON c.id = ea.customer_id
      WHERE ea.email = $1 AND ea.is_active = TRUE
      LIMIT 1
    `, [email]);
    const account = rows[0];
    if (!account || !(await verifyEmailPassword(password, account.password_hash))) {
      const state = attempts.get(key) || { startedAt: now, count: 0 };
      state.count += 1;
      attempts.set(key, state);
      fail(response, 401, "อีเมลหรือรหัสผ่านไม่ถูกต้อง");
      return;
    }

    attempts.delete(key);
    await getPool().query(`
      UPDATE email_accounts SET last_login_at = NOW(), updated_at = NOW() WHERE email = $1
    `, [email]);
    await getPool().query("UPDATE customers SET last_seen_at = NOW(), updated_at = NOW() WHERE id = $1", [account.customer_id]);

    const user = {
      provider: "email",
      sub: String(account.customer_id),
      email: account.email,
      name: account.display_name,
      email_verified: account.email_verified,
    };
    response.status(200).json({ success: true, user, accessToken: createEmailAccessToken(account) });
  } catch (error) {
    console.error("Email login failed:", error);
    fail(response, 500, "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่ภายหลัง");
  }
}
