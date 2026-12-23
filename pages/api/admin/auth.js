import {
  adminCredentialsMatch,
  clearAdminSession,
  setAdminSession,
  verifyAdminRequest,
} from "../../../lib/adminAuth";

export default function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");

  if (request.method === "GET") {
    response.status(200).json({ authenticated: verifyAdminRequest(request) });
    return;
  }

  if (request.method === "DELETE") {
    clearAdminSession(response);
    response.status(200).json({ success: true });
    return;
  }

  if (request.method !== "POST") {
    response.setHeader("Allow", "GET, POST, DELETE");
    response.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  const { username, password } = request.body || {};
  if (!adminCredentialsMatch(username, password)) {
    response.status(401).json({ success: false, message: "รหัสเข้าสู่ระบบไม่ถูกต้อง" });
    return;
  }

  setAdminSession(response);
  response.status(200).json({ success: true });
}
