import { useCallback, useEffect, useMemo, useState } from "react";
import AdminShell from "../../components/admin/AdminShell";
import AdminIcon from "../../components/admin/AdminIcon";
import { verifyAdminRequest } from "../../lib/adminAuth";
import { SKIN_TYPE_OPTIONS } from "../../lib/routineSets";

export async function getServerSideProps({ req }) {
  return verifyAdminRequest(req) ? { props: {} } : { redirect: { destination: "/admin/login", permanent: false } };
}

const emptyForm = {
  skin_type: "oily",
  set_price: "",
  discount_percent: "0",
  purchase_url: "",
  is_active: true,
  product_ids: [],
};
const skinTypeLabel = (value) => SKIN_TYPE_OPTIONS.find((option) => option.value === value)?.label || value;
const discountedPrice = (price, discount) => Number(price) * (1 - Number(discount) / 100);
const formatBaht = (value) => `฿${Number(value).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

export default function AdminRoutineSets() {
  const [items, setItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [productToAdd, setProductToAdd] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/routine-sets");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "โหลด routine sets ไม่สำเร็จ");
      setItems(data.items || []);
      setProducts(data.products || []);
      setError("");
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const productById = useMemo(() => new Map(products.map((product) => [String(product.id), product])), [products]);
  const occupiedSkinTypes = useMemo(() => new Set(
    items.filter((item) => !(open && item.id === editing?.id)).map((item) => item.skin_type),
  ), [items, editing, open]);
  const availableSkinType = SKIN_TYPE_OPTIONS.find((type) => !occupiedSkinTypes.has(type.value));
  const selectedProducts = form.product_ids.map((id) => productById.get(String(id))).filter(Boolean);
  const estimatedPrice = discountedPrice(form.set_price || 0, form.discount_percent || 0);

  const startCreate = () => {
    if (!availableSkinType) return;
    setEditing(null);
    setForm({ ...emptyForm, skin_type: availableSkinType.value });
    setProductToAdd("");
    setError("");
    setNotice("");
    setOpen(true);
  };

  const startEdit = (item) => {
    setEditing(item);
    setForm({
      skin_type: item.skin_type,
      set_price: String(item.set_price),
      discount_percent: String(item.discount_percent),
      purchase_url: item.purchase_url || "",
      is_active: item.is_active,
      product_ids: (item.products || []).map((product) => Number(product.id)),
    });
    setProductToAdd("");
    setError("");
    setNotice("");
    setOpen(true);
  };

  const addProduct = () => {
    const id = Number(productToAdd);
    if (!Number.isSafeInteger(id) || form.product_ids.length >= 4 || form.product_ids.includes(id)) return;
    setForm((current) => ({ ...current, product_ids: [...current.product_ids, id] }));
    setProductToAdd("");
  };

  const removeProduct = (id) => {
    setForm((current) => ({ ...current, product_ids: current.product_ids.filter((item) => item !== id) }));
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch(editing ? `/api/admin/routine-sets/${editing.id}` : "/api/admin/routine-sets", {
        method: editing ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "บันทึก routine set ไม่สำเร็จ");
      setOpen(false);
      setNotice(editing ? "บันทึก routine set แล้ว" : "เพิ่ม routine set แล้ว");
      await load();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item) => {
    const setLabel = `ชุดที่ ${item.set_number}`;
    if (!window.confirm(`ลบ ${setLabel} ของ${skinTypeLabel(item.skin_type)} ใช่ไหม?`)) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/routine-sets/${item.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "ลบ routine set ไม่สำเร็จ");
      setNotice(`ลบ ${setLabel} แล้ว`);
      await load();
    } catch (removeError) {
      setError(removeError.message);
    }
  };

  return (
    <AdminShell title="จัดการ Routine Sets" eyebrow="SKINCARE ROUTINES">
      <div className="admin-toolbar">
        <p className="routine-set-intro">กำหนดชุดสินค้า ราคา ส่วนลด และลิงก์ซื้อแยกตามประเภทผิว ข้อมูลส่วนนี้ยังไม่แสดงในหน้าลูกค้า</p>
        <button type="button" className="admin-primary-button" onClick={startCreate} disabled={!availableSkinType}>
          <AdminIcon name="add" size={17} /> {availableSkinType ? "เพิ่ม Routine Set" : "ครบทุกประเภทผิวแล้ว"}
        </button>
      </div>
      {error && <div className="admin-alert error">{error}</div>}
      {notice && <div className="admin-alert success">{notice}</div>}

      <section className="admin-panel routine-set-panel">
        <div className="admin-panel-heading">
          <div><div className="admin-eyebrow">ROUTINE CATALOG</div><h2>ชุดแนะนำตามประเภทผิว</h2></div>
          <span className="admin-count-pill">{items.length} ชุด</span>
        </div>
        {loading ? <p className="routine-set-empty">กำลังโหลดข้อมูล…</p> : items.length === 0 ? (
          <p className="routine-set-empty">ยังไม่มี Routine Set กด “เพิ่ม Routine Set” เพื่อเริ่มสร้างชุดแรก</p>
        ) : (
          <div className="routine-set-grid">
            {items.map((item) => {
              const finalPrice = discountedPrice(item.set_price, item.discount_percent);
              return (
                <article className="routine-set-card" key={item.id}>
                  <div className="routine-set-card-head">
                    <div><span className="routine-set-type">{skinTypeLabel(item.skin_type)}</span></div>
                    <span className={`admin-status ${item.is_active ? "success" : "neutral"}`}>{item.is_active ? "เปิดใช้" : "ปิดใช้"}</span>
                  </div>
                  <div className="routine-set-products">
                    {(item.products || []).map((product) => (
                      <div className="routine-set-product" key={product.id}>
                        <img src={product.image_url || "/images/products/unknow.png"} alt="" />
                        <span>{product.name}</span>
                      </div>
                    ))}
                  </div>
                  <div className="routine-set-price">
                    <span>ราคาชุด <strong>{formatBaht(item.set_price)}</strong></span>
                    <span>ส่วนลด <strong>{Number(item.discount_percent)}%</strong></span>
                    <span>หลังลด <strong>{formatBaht(finalPrice)}</strong></span>
                  </div>
                  {item.purchase_url && <a className="routine-set-buy-link" href={item.purchase_url} target="_blank" rel="noreferrer">เปิดลิงก์ซื้อ ↗</a>}
                  <div className="routine-set-actions">
                    <button type="button" onClick={() => startEdit(item)}>แก้ไข</button>
                    <button type="button" className="danger" onClick={() => remove(item)}>ลบ</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {open && (
        <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setOpen(false); }}>
          <section className="admin-modal routine-set-modal" role="dialog" aria-modal="true" aria-labelledby="routine-set-modal-title">
            <div className="admin-modal-head">
              <div><div className="admin-eyebrow">ROUTINE DETAILS</div><h2 id="routine-set-modal-title">{editing ? "แก้ไข Routine Set" : "เพิ่ม Routine Set"}</h2></div>
              <button type="button" className="admin-icon-button" onClick={() => setOpen(false)} aria-label="ปิด"><AdminIcon name="close" size={17} /></button>
            </div>
            <form className="routine-set-form" onSubmit={save}>
                <label>ประเภทผิว<select value={form.skin_type} onChange={(event) => setForm((current) => ({ ...current, skin_type: event.target.value }))}>{SKIN_TYPE_OPTIONS.map((type) => <option key={type.value} value={type.value} disabled={occupiedSkinTypes.has(type.value) && type.value !== form.skin_type}>{type.label}{occupiedSkinTypes.has(type.value) && type.value !== form.skin_type ? " · มีชุดแล้ว" : ""}</option>)}</select></label>
              <div className="routine-set-form-row">
                <label>ราคาชุด (บาท)<input type="number" min="0" max="9999999999.99" step="0.01" value={form.set_price} onChange={(event) => setForm((current) => ({ ...current, set_price: event.target.value }))} required /></label>
                <label>ส่วนลด (%)<input type="number" min="0" max="100" step="0.01" value={form.discount_percent} onChange={(event) => setForm((current) => ({ ...current, discount_percent: event.target.value }))} required /></label>
              </div>
              <label>ลิงก์ช่องทางซื้อ<input type="url" value={form.purchase_url} onChange={(event) => setForm((current) => ({ ...current, purchase_url: event.target.value }))} placeholder="https://..." /></label>
              <div className="routine-set-product-picker">
                <div className="routine-set-picker-heading"><strong>สินค้าในชุด</strong><span>{form.product_ids.length}/4 รายการ</span></div>
                <div className="routine-set-add-row">
                  <select value={productToAdd} onChange={(event) => setProductToAdd(event.target.value)} disabled={form.product_ids.length >= 4}>
                    <option value="">เลือกสินค้า</option>
                    {products.filter((product) => !form.product_ids.includes(Number(product.id))).map((product) => (
                      <option key={product.id} value={product.id}>{product.name}{product.brand ? ` · ${product.brand}` : ""}{!product.is_active ? " · ปิดขาย" : ""}</option>
                    ))}
                  </select>
                  <button type="button" className="admin-secondary-button" onClick={addProduct} disabled={!productToAdd || form.product_ids.length >= 4}>เพิ่มสินค้า</button>
                </div>
                {selectedProducts.length > 0 ? (
                  <ol className="routine-set-selected-products">
                    {selectedProducts.map((product, index) => (
                      <li key={product.id}>
                        <span className="routine-set-order">{index + 1}</span>
                        <span>{product.name}</span>
                        <button type="button" onClick={() => removeProduct(Number(product.id))} aria-label={`นำ ${product.name} ออกจากชุด`}>เอาออก</button>
                      </li>
                    ))}
                  </ol>
                ) : <p className="routine-set-hint">เลือกสินค้าอย่างน้อย 1 รายการ และเพิ่มได้สูงสุด 4 รายการ</p>}
              </div>
              <div className="routine-set-preview-price">ราคาหลังหักส่วนลดโดยประมาณ <strong>{formatBaht(estimatedPrice)}</strong></div>
              <label className="admin-checkbox-label"><input type="checkbox" checked={form.is_active} onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))} /> เปิดใช้ชุดนี้</label>
              {error && <div className="admin-alert error">{error}</div>}
              <div className="admin-modal-actions">
                <button type="button" className="admin-secondary-button" onClick={() => setOpen(false)}>ยกเลิก</button>
                <button type="submit" className="admin-primary-button" disabled={saving}>{saving ? "กำลังบันทึก…" : "บันทึก Routine Set"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </AdminShell>
  );
}
