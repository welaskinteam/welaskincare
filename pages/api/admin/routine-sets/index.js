import { getPool } from "../../../../lib/db";
import { requireAdmin } from "../../../../lib/adminAuth";
import { parseRoutineSet, selectRoutineSets } from "../../../../lib/routineSets";

async function writeItems(client, routineSetId, productIds) {
  await client.query(
    `INSERT INTO routine_set_items (routine_set_id, product_id, position)
     SELECT $1, product_id, position::smallint
     FROM unnest($2::bigint[]) WITH ORDINALITY AS selected(product_id, position)`,
    [routineSetId, productIds],
  );
}

async function validateProducts(client, productIds) {
  const { rows } = await client.query(
    "SELECT id FROM products WHERE id = ANY($1::bigint[])",
    [productIds],
  );
  return rows.length === productIds.length;
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!requireAdmin(request, response)) return;
  const pool = getPool();

  try {
    if (request.method === "GET") {
      const [routineSets, productResult] = await Promise.all([
        selectRoutineSets(pool),
        pool.query("SELECT id, name, brand, slug, image_url, price, is_active FROM products ORDER BY is_active DESC, name ASC"),
      ]);
      response.status(200).json({ success: true, items: routineSets, products: productResult.rows });
      return;
    }

    if (request.method === "POST") {
      const parsed = parseRoutineSet(request.body);
      if (parsed.error) {
        response.status(400).json({ success: false, message: parsed.error });
        return;
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const existing = await client.query("SELECT id FROM routine_sets WHERE skin_type=$1 LIMIT 1", [parsed.values.skinType]);
        if (existing.rows.length) {
          await client.query("ROLLBACK");
          response.status(409).json({ success: false, message: "ประเภทผิวนี้มี Routine Set อยู่แล้ว" });
          return;
        }
        if (!(await validateProducts(client, parsed.values.productIds))) {
          await client.query("ROLLBACK");
          response.status(400).json({ success: false, message: "มีสินค้าบางรายการที่ไม่พบในระบบ" });
          return;
        }
        const { rows } = await client.query(
          `INSERT INTO routine_sets (skin_type, set_price, discount_percent, purchase_url, is_active)
           VALUES ($1,$2,$3,$4,$5) RETURNING id`,
          [parsed.values.skinType, parsed.values.setPrice, parsed.values.discountPercent,
            parsed.values.purchaseUrl, parsed.values.isActive],
        );
        await writeItems(client, rows[0].id, parsed.values.productIds);
        await client.query("COMMIT");
        response.status(201).json({ success: true, id: rows[0].id });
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

    response.setHeader("Allow", "GET, POST");
    response.status(405).json({ success: false, message: "Method not allowed" });
  } catch (error) {
    console.error("Admin routine sets request failed:", error);
    response.status(500).json({ success: false, message: "จัดการ routine set ไม่สำเร็จ" });
  }
}
