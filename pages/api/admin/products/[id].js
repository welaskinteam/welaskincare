import { query } from "../../../../lib/db";
import { requireAdmin } from "../../../../lib/adminAuth";

function cleanText(value, maxLength = 5000) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text.slice(0, maxLength) : null;
}

function parseProduct(body = {}) {
  const name = cleanText(body.name, 255);
  const slug = cleanText(body.slug, 191)?.toLowerCase();
  const categoryId = Number(body.category_id);
  const price = body.price === "" || body.price === null || body.price === undefined ? null : Number(body.price);
  if (!name) return { error: "กรุณากรอกชื่อสินค้า" };
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return { error: "Slug ต้องใช้ตัวอักษรอังกฤษ ตัวเลข และขีดกลาง" };
  if (!Number.isInteger(categoryId) || categoryId < 1) return { error: "กรุณาเลือกหมวดหมู่สินค้า" };
  if (price !== null && (!Number.isFinite(price) || price < 0)) return { error: "ราคาต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป" };
  return { values: [categoryId, name, slug, cleanText(body.brand, 150), cleanText(body.description, 10000), cleanText(body.recommendation_focus, 255), price, cleanText(body.image_url, 500), cleanText(body.product_url, 500), body.is_active !== false] };
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!requireAdmin(request, response)) return;
  const id = Number(request.query.id);
  if (!Number.isInteger(id) || id < 1) {
    response.status(400).json({ success: false, message: "รหัสสินค้าไม่ถูกต้อง" });
    return;
  }

  try {
    if (request.method === "PUT") {
      const parsed = parseProduct(request.body);
      if (parsed.error) {
        response.status(400).json({ success: false, message: parsed.error });
        return;
      }
      const { rows } = await query(`
        UPDATE products SET category_id=$1, name=$2, slug=$3, brand=$4,
          description=$5, recommendation_focus=$6, price=$7, image_url=$8,
          product_url=$9, is_active=$10, updated_at=NOW()
        WHERE id=$11 RETURNING id, name, slug
      `, [...parsed.values, id]);
      if (!rows.length) {
        response.status(404).json({ success: false, message: "ไม่พบสินค้า" });
        return;
      }
      response.status(200).json({ success: true, item: rows[0] });
      return;
    }

    if (request.method === "DELETE") {
      const { rows } = await query("DELETE FROM products WHERE id=$1 RETURNING image_url", [id]);
      const rowCount = rows.length;
      const imageId = rows[0]?.image_url?.match(/^\/api\/product-images\/([0-9a-f-]{36})$/i)?.[1];
      if (imageId) {
        await query(`
          DELETE FROM product_images i
          WHERE i.id = $1::uuid
            AND NOT EXISTS (SELECT 1 FROM products p WHERE p.image_url = '/api/product-images/' || i.id::text)
        `, [imageId]);
      }
      response.status(rowCount ? 200 : 404).json({ success: rowCount > 0, message: rowCount ? "ลบสินค้าแล้ว" : "ไม่พบสินค้า" });
      return;
    }

    response.setHeader("Allow", "PUT, DELETE");
    response.status(405).json({ success: false, message: "Method not allowed" });
  } catch (error) {
    console.error("Admin product update failed:", error);
    const conflict = error.code === "23505";
    response.status(conflict ? 409 : 500).json({
      success: false,
      message: conflict ? "Slug นี้ถูกใช้แล้ว กรุณาใช้ slug อื่น" : "บันทึกสินค้าไม่สำเร็จ",
    });
  }
}
