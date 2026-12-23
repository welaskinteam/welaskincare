import { query } from "../../../lib/db";
import { SKIN_TYPE_OPTIONS } from "../../../lib/routineSets";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  const skinType = typeof request.query.skin_type === "string" ? request.query.skin_type : "";
  if (!SKIN_TYPE_OPTIONS.some((option) => option.value === skinType)) {
    response.status(400).json({ success: false, message: "ประเภทผิวไม่ถูกต้อง" });
    return;
  }

  try {
    const { rows } = await query(`
      SELECT rs.id, rs.skin_type, rs.set_price, rs.discount_percent,
             ROUND(rs.set_price * (1 - rs.discount_percent / 100), 2) AS final_price,
             rs.purchase_url,
             COALESCE(
               json_agg(json_build_object(
                 'id', p.id, 'name', p.name, 'brand', p.brand, 'slug', p.slug,
                 'image_url', p.image_url, 'product_url', p.product_url,
                 'category', pc.name, 'position', rsi.position
               ) ORDER BY rsi.position) FILTER (WHERE p.id IS NOT NULL),
               '[]'::json
             ) AS products
      FROM routine_sets rs
      LEFT JOIN routine_set_items rsi ON rsi.routine_set_id = rs.id
      LEFT JOIN products p ON p.id = rsi.product_id
      LEFT JOIN product_categories pc ON pc.id = p.category_id
      WHERE rs.skin_type = $1 AND rs.is_active = TRUE
      GROUP BY rs.id, rs.skin_type, rs.set_price, rs.discount_percent, rs.purchase_url
      LIMIT 1
    `, [skinType]);
    response.status(200).json({ success: true, routineSet: rows[0] || null });
  } catch (error) {
    console.error("Routine set request failed:", error);
    response.status(500).json({ success: false, message: "โหลด Routine Set ไม่สำเร็จ" });
  }
}
