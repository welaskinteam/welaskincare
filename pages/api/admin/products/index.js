import { query } from "../../../../lib/db";
import { requireAdmin } from "../../../../lib/adminAuth";

function cleanText(value, maxLength = 5000) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text.slice(0, maxLength) : null;
}

function productValues(body = {}) {
  const name = cleanText(body.name, 255);
  const slug = cleanText(body.slug, 191)?.toLowerCase();
  const categoryId = Number(body.category_id);
  const price = body.price === "" || body.price === null || body.price === undefined ? null : Number(body.price);

  if (!name) return { error: "กรุณากรอกชื่อสินค้า" };
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { error: "Slug ต้องใช้ตัวอักษรอังกฤษ ตัวเลข และขีดกลาง" };
  }
  if (!Number.isInteger(categoryId) || categoryId < 1) return { error: "กรุณาเลือกหมวดหมู่สินค้า" };
  if (price !== null && (!Number.isFinite(price) || price < 0)) return { error: "ราคาต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป" };

  return {
    values: [
      categoryId,
      name,
      slug,
      cleanText(body.brand, 150),
      cleanText(body.description, 10000),
      cleanText(body.recommendation_focus, 255),
      price,
      cleanText(body.image_url, 500),
      cleanText(body.product_url, 500),
      body.is_active !== false,
    ],
  };
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!requireAdmin(request, response)) return;

  try {
    if (request.method === "GET") {
      const [products, categories] = await Promise.all([
        query(`
          SELECT p.id, p.category_id, p.name, p.slug, p.brand, p.description,
                 p.recommendation_focus, p.price, p.image_url, p.product_url,
                 p.is_active, p.created_at, p.updated_at, pc.name AS category_name
          FROM products p LEFT JOIN product_categories pc ON pc.id = p.category_id
          ORDER BY p.updated_at DESC, p.id DESC
        `),
        query("SELECT id, name, slug FROM product_categories ORDER BY id"),
      ]);
      response.status(200).json({ success: true, items: products.rows, categories: categories.rows });
      return;
    }

    if (request.method === "POST") {
      const parsed = productValues(request.body);
      if (parsed.error) {
        response.status(400).json({ success: false, message: parsed.error });
        return;
      }
      const { rows } = await query(`
        INSERT INTO products
          (category_id, name, slug, brand, description, recommendation_focus,
           price, image_url, product_url, is_active)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        RETURNING id, name, slug
      `, parsed.values);
      response.status(201).json({ success: true, item: rows[0] });
      return;
    }

    response.setHeader("Allow", "GET, POST");
    response.status(405).json({ success: false, message: "Method not allowed" });
  } catch (error) {
    console.error("Admin products request failed:", error);
    const conflict = error.code === "23505";
    response.status(conflict ? 409 : 500).json({
      success: false,
      message: conflict ? "Slug นี้ถูกใช้แล้ว กรุณาใช้ slug อื่น" : "ดำเนินการเกี่ยวกับสินค้าไม่สำเร็จ",
    });
  }
}
