import { query } from "../../../lib/db";
import { requireAdmin } from "../../../lib/adminAuth";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!requireAdmin(request, response)) return;
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  try {
    const [stats, recent, activity] = await Promise.all([
      query(`
        SELECT
          (SELECT COUNT(*)::int FROM customers) AS customers,
          (SELECT COUNT(*)::int FROM products) AS products,
          (SELECT COUNT(*)::int FROM products WHERE is_active = TRUE) AS active_products,
          (SELECT COUNT(*)::int FROM skin_analysis_sessions) AS analyses,
          (SELECT COUNT(*)::int FROM skin_analysis_sessions WHERE created_at >= NOW() - INTERVAL '7 days') AS analyses_7d
      `),
      query(`
        SELECT s.id, s.status, s.source, s.started_at, s.completed_at,
               c.display_name, c.email, c.provider
        FROM skin_analysis_sessions s
        LEFT JOIN customers c ON c.id = s.customer_id
        ORDER BY s.started_at DESC, s.id DESC
        LIMIT 8
      `),
      query(`
        SELECT day::date AS day, COUNT(s.id)::int AS count
        FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day') AS days(day)
        LEFT JOIN skin_analysis_sessions s ON s.created_at::date = day::date
        GROUP BY day
        ORDER BY day
      `),
    ]);

    response.status(200).json({
      success: true,
      stats: stats.rows[0],
      recentAnalyses: recent.rows,
      activity: activity.rows,
    });
  } catch (error) {
    console.error("Admin overview query failed:", error);
    response.status(500).json({ success: false, message: "โหลดภาพรวมไม่สำเร็จ" });
  }
}
