import { getPool } from "../../../../lib/db";
import { requireAdmin } from "../../../../lib/adminAuth";
import { parseRoutineSet } from "../../../../lib/routineSets";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!requireAdmin(request, response)) return;
  const id = Number(request.query.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    response.status(400).json({ success: false, message: "รหัส routine set ไม่ถูกต้อง" });
    return;
  }

  const pool = getPool();
  try {
    if (request.method === "PUT") {
      const parsed = parseRoutineSet(request.body);
      if (parsed.error) {
        response.status(400).json({ success: false, message: parsed.error });
        return;
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const existing = await client.query(
          "SELECT id FROM routine_sets WHERE skin_type=$1 AND id<>$2 LIMIT 1",
          [parsed.values.skinType, id],
        );
        if (existing.rows.length) {
          await client.query("ROLLBACK");
          response.status(409).json({ success: false, message: "ประเภทผิวนี้มี Routine Set อยู่แล้ว" });
          return;
        }
        const productResult = await client.query(
          "SELECT id FROM products WHERE id = ANY($1::bigint[])",
          [parsed.values.productIds],
        );
        if (productResult.rows.length !== parsed.values.productIds.length) {
          await client.query("ROLLBACK");
          response.status(400).json({ success: false, message: "มีสินค้าบางรายการที่ไม่พบในระบบ" });
          return;
        }
        const { rows } = await client.query(
          `UPDATE routine_sets SET skin_type=$1, set_price=$2, discount_percent=$3,
             purchase_url=$4, is_active=$5, updated_at=NOW()
           WHERE id=$6 RETURNING id`,
          [parsed.values.skinType, parsed.values.setPrice, parsed.values.discountPercent,
            parsed.values.purchaseUrl, parsed.values.isActive, id],
        );
        if (!rows.length) {
          await client.query("ROLLBACK");
          response.status(404).json({ success: false, message: "ไม่พบ routine set" });
          return;
        }
        await client.query("DELETE FROM routine_set_items WHERE routine_set_id=$1", [id]);
        await client.query(
          `INSERT INTO routine_set_items (routine_set_id, product_id, position)
           SELECT $1, product_id, position::smallint
           FROM unnest($2::bigint[]) WITH ORDINALITY AS selected(product_id, position)`,
          [id, parsed.values.productIds],
        );
        await client.query("COMMIT");
        response.status(200).json({ success: true, id });
      } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") {
          response.status(409).json({ success: false, message: "ประเภทผิวนี้มี Routine Set อยู่แล้ว" });
        } else throw error;
      } finally {
        client.release();
      }
      return;
    }

    if (request.method === "DELETE") {
      const result = await pool.query("DELETE FROM routine_sets WHERE id=$1 RETURNING id", [id]);
      response.status(result.rowCount ? 200 : 404).json({
        success: result.rowCount > 0,
        message: result.rowCount ? "ลบ routine set แล้ว" : "ไม่พบ routine set",
      });
      return;
    }

    response.setHeader("Allow", "PUT, DELETE");
    response.status(405).json({ success: false, message: "Method not allowed" });
  } catch (error) {
    console.error("Admin routine set update failed:", error);
    response.status(500).json({ success: false, message: "บันทึก routine set ไม่สำเร็จ" });
  }
}
