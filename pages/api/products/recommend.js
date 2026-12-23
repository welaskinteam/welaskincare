import { query } from "../../../lib/db";

function terms(value) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return values
    .filter((item) => typeof item === "string")
    .map((item) => item.trim().toLowerCase().replace(/[\s-]+/g, "_"))
    .filter(Boolean)
    .slice(0, 20);
}

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ message: "Method not allowed" });
    return;
  }

  const skinType = terms(request.body?.skin_type)[0] || null;
  const concerns = terms(request.body?.concerns);
  const goal = terms(request.body?.goal);
  const signals = [...new Set([skinType, ...concerns, ...goal].filter(Boolean))];

  try {
    const { rows } = await query(`
      SELECT p.id, p.name, p.slug, p.brand, p.description,
             p.recommendation_focus, p.price, p.image_url, p.product_url,
             pc.name AS category,
             COALESCE((
               SELECT COUNT(*)::int
               FROM unnest($1::text[]) AS signals(signal)
               WHERE concat_ws(' ', p.recommendation_focus, p.description, p.name, p.brand)
                     ILIKE '%' || replace(signal, '_', ' ') || '%'
                  OR concat_ws(' ', p.recommendation_focus, p.description, p.name, p.brand)
                     ILIKE '%' || signal || '%'
             ), 0) AS relevance
      FROM products p
      LEFT JOIN product_categories pc ON pc.id = p.category_id
      WHERE p.is_active = TRUE
      ORDER BY relevance DESC, p.id ASC
      LIMIT 12
    `, [signals]);
    response.setHeader("Cache-Control", "no-store");
    response.status(200).json({ success: true, count: rows.length, items: rows });
  } catch (error) {
    console.error("Product recommendation query failed:", error);
    response.status(500).json({ success: false, message: "Unable to recommend products." });
  }
}
