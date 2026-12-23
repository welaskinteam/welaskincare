import { query } from "../../../../lib/db";
import { requireAdmin } from "../../../../lib/adminAuth";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!requireAdmin(request, response)) return;
  if (request.method !== "DELETE") {
    response.setHeader("Allow", "DELETE");
    response.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  const id = String(request.query.id || "");
  try {
    const result = await query(`
      DELETE FROM product_images i
      WHERE i.id = $1::uuid
        AND NOT EXISTS (SELECT 1 FROM products p WHERE p.image_url = '/api/product-images/' || i.id::text)
    `, [id]);
    response.status(200).json({ success: true, deleted: result.rowCount > 0 });
  } catch (error) {
    if (error.code === "22P02") {
      response.status(400).json({ success: false, message: "รหัสรูปภาพไม่ถูกต้อง" });
      return;
    }
    console.error("Admin product image cleanup failed:", error);
    response.status(500).json({ success: false, message: "ลบรูปชั่วคราวไม่สำเร็จ" });
  }
}
