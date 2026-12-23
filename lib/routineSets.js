export const SKIN_TYPE_OPTIONS = [
  { value: "normal", label: "ผิวธรรมดา (Normal)" },
  { value: "dry", label: "ผิวแห้ง (Dry)" },
  { value: "oily", label: "ผิวมัน (Oily)" },
  { value: "combination", label: "ผิวผสม (Combination)" },
  { value: "sensitive", label: "ผิวบอบบางแพ้ง่าย (Sensitive)" },
];

export function parseRoutineSet(body = {}) {
  const skinType = typeof body.skin_type === "string" ? body.skin_type : "";
  const setPrice = body.set_price === "" || body.set_price === null || body.set_price === undefined
    ? NaN
    : Number(body.set_price);
  const discountPercent = body.discount_percent === "" || body.discount_percent === null || body.discount_percent === undefined
    ? 0
    : Number(body.discount_percent);
  const purchaseUrl = typeof body.purchase_url === "string" ? body.purchase_url.trim() : "";
  const productIds = Array.isArray(body.product_ids)
    ? body.product_ids.map(Number)
    : [];

  if (!SKIN_TYPE_OPTIONS.some((option) => option.value === skinType)) return { error: "กรุณาเลือกประเภทผิว" };
  if (!Number.isFinite(setPrice) || setPrice < 0 || setPrice > 9999999999.99) return { error: "กรุณาระบุราคาชุดให้ถูกต้อง" };
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) return { error: "ส่วนลดต้องอยู่ระหว่าง 0 ถึง 100 เปอร์เซ็นต์" };
  if (productIds.length < 1 || productIds.length > 4 || productIds.some((id) => !Number.isSafeInteger(id) || id < 1)
      || new Set(productIds).size !== productIds.length) return { error: "เลือกสินค้าไม่ซ้ำกัน 1–4 รายการ" };
  if (purchaseUrl) {
    try {
      const url = new URL(purchaseUrl);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("invalid protocol");
    } catch {
      return { error: "ลิงก์ซื้อต้องเป็น URL ที่ขึ้นต้นด้วย http:// หรือ https://" };
    }
  }

  return {
    values: {
      skinType,
      setPrice,
      discountPercent,
      purchaseUrl: purchaseUrl || null,
      isActive: body.is_active !== false,
      productIds,
    },
  };
}

export async function selectRoutineSets(db) {
  const { rows } = await db.query(`
    SELECT rs.id, rs.skin_type, rs.set_price, rs.discount_percent,
           rs.purchase_url, rs.is_active, rs.created_at, rs.updated_at,
           ROW_NUMBER() OVER (PARTITION BY rs.skin_type ORDER BY rs.id) AS set_number,
           COALESCE(
             json_agg(json_build_object(
               'id', p.id, 'name', p.name, 'slug', p.slug, 'brand', p.brand,
               'image_url', p.image_url, 'price', p.price, 'position', rsi.position
             ) ORDER BY rsi.position) FILTER (WHERE p.id IS NOT NULL),
             '[]'::json
           ) AS products
    FROM routine_sets rs
    LEFT JOIN routine_set_items rsi ON rsi.routine_set_id = rs.id
    LEFT JOIN products p ON p.id = rsi.product_id
    GROUP BY rs.id, rs.skin_type, rs.set_price, rs.discount_percent,
             rs.purchase_url, rs.is_active, rs.created_at, rs.updated_at
    ORDER BY rs.skin_type, rs.id
  `);
  return rows;
}
