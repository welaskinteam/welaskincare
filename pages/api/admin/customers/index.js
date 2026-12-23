import { query } from "../../../../lib/db";
import { requireAdmin } from "../../../../lib/adminAuth";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!requireAdmin(request, response)) return;
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  const search = typeof request.query.search === "string" ? request.query.search.trim().slice(0, 120) : "";
  const limit = Math.min(100, Math.max(1, Number(request.query.limit) || 25));
  const offset = Math.max(0, Number(request.query.offset) || 0);
  try {
    const [customers, total] = await Promise.all([
      query(`
        SELECT c.id, c.provider, c.provider_user_id, c.email, c.display_name,
               c.email_verified, c.created_at, c.updated_at, c.last_seen_at,
               COUNT(s.id)::int AS analysis_count,
               MAX(s.started_at) AS last_analysis_at
        FROM customers c
        LEFT JOIN skin_analysis_sessions s ON s.customer_id = c.id
        WHERE ($1 = '' OR c.display_name ILIKE '%' || $1 || '%'
                        OR c.email ILIKE '%' || $1 || '%'
                        OR c.provider_user_id ILIKE '%' || $1 || '%')
        GROUP BY c.id
        ORDER BY c.last_seen_at DESC NULLS LAST, c.id DESC
        LIMIT $2 OFFSET $3
      `, [search, limit, offset]),
      query(`
        SELECT COUNT(*)::int AS total FROM customers c
        WHERE ($1 = '' OR c.display_name ILIKE '%' || $1 || '%'
                        OR c.email ILIKE '%' || $1 || '%'
                        OR c.provider_user_id ILIKE '%' || $1 || '%')
      `, [search]),
    ]);
    response.status(200).json({ success: true, items: customers.rows, total: total.rows[0].total, limit, offset });
  } catch (error) {
    console.error("Admin customer list failed:", error);
    response.status(500).json({ success: false, message: "โหลดรายชื่อลูกค้าไม่สำเร็จ" });
  }
}
