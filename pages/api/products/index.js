import { query } from "../../../lib/db";

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.status(405).json({ message: "Method not allowed" });
    return;
  }

  try {
    const { rows } = await query(`
      SELECT p.id, p.name, p.slug, p.brand, p.description,
             p.recommendation_focus, p.price, p.image_url, p.product_url,
             pc.name AS category
      FROM products p
      LEFT JOIN product_categories pc ON pc.id = p.category_id
      WHERE p.is_active = TRUE
      ORDER BY p.id ASC
    `);
    response.setHeader("Cache-Control", "no-store");
    response.status(200).json({ success: true, count: rows.length, items: rows });
  } catch (error) {
    console.error("Product database query failed:", error);
    response.status(500).json({ success: false, message: "Unable to load products." });
  }
}
