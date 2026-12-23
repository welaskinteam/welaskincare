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

  const id = Number(request.query.id);
  if (!Number.isInteger(id) || id < 1) {
    response.status(400).json({ success: false, message: "รหัสลูกค้าไม่ถูกต้อง" });
    return;
  }
  try {
    const [customer, analyses] = await Promise.all([
      query(`
        SELECT id, provider, provider_user_id, email, display_name,
               email_verified, created_at, updated_at, last_seen_at
        FROM customers WHERE id=$1
      `, [id]),
      query(`
        SELECT id, session_uuid, status, source, model_version, inference_ms,
               failure_code, failure_message, started_at, completed_at, created_at,
               analysis_payload
        FROM skin_analysis_sessions WHERE customer_id=$1
        ORDER BY started_at DESC, id DESC LIMIT 100
      `, [id]),
    ]);
    if (!customer.rows.length) {
      response.status(404).json({ success: false, message: "ไม่พบลูกค้า" });
      return;
    }

    const productIds = [...new Set(analyses.rows.flatMap((analysis) => {
      const payload = analysis.analysis_payload || {};
      const recommendations = payload.recommendations || payload.product_recommendations || [];
      return Array.isArray(recommendations)
        ? recommendations.map((item) => Number(item.product_id || item.id)).filter((value) => Number.isSafeInteger(value) && value > 0)
        : [];
    }))];
    const products = productIds.length
      ? await query(`
          SELECT p.id, p.name, p.slug, p.brand, p.category_id, pc.name AS category_name,
                 p.price, p.image_url, p.product_url
          FROM products p LEFT JOIN product_categories pc ON pc.id = p.category_id
          WHERE p.id = ANY($1::bigint[])
        `, [productIds])
      : { rows: [] };
    const productById = new Map(products.rows.map((product) => [String(product.id), product]));
    const hydratedAnalyses = analyses.rows.map((analysis) => {
      const payload = analysis.analysis_payload || {};
      const source = payload.recommendations || payload.product_recommendations || [];
      const recommendations = Array.isArray(source) ? source.map((item) => {
        const product = productById.get(String(item.product_id || item.id));
        return {
          ...item,
          product_id: item.product_id || item.id || product?.id || null,
          name: item.name || item.product_name || product?.name || "สินค้าไม่พร้อมแสดง",
          brand: item.brand || product?.brand || null,
          image_url: item.image_url || item.image || product?.image_url || "/images/products/unknow.png",
          category: item.category || product?.category_name || null,
          product_url: item.product_url || item.url || product?.product_url || null,
          price: item.price ?? product?.price ?? null,
        };
      }) : [];
      return { ...analysis, analysis_payload: { ...payload, recommendations } };
    });

    response.status(200).json({ success: true, customer: customer.rows[0], analyses: hydratedAnalyses });
  } catch (error) {
    console.error("Admin customer detail failed:", error);
    response.status(500).json({ success: false, message: "โหลดรายละเอียดลูกค้าไม่สำเร็จ" });
  }
}
