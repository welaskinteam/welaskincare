import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import AdminShell from "../../components/admin/AdminShell";
import AdminIcon from "../../components/admin/AdminIcon";
import { verifyAdminRequest } from "../../lib/adminAuth";

export async function getServerSideProps({ req }) {
  return verifyAdminRequest(req) ? { props: {} } : { redirect: { destination: "/admin/login", permanent: false } };
}

const emptyProduct = { category_id: "", name: "", slug: "", brand: "", description: "", recommendation_focus: "", price: "", image_url: "", product_url: "", is_active: true };
const slugify = (value) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function prepareProductImage(file) {
  if (!file.type.startsWith("image/")) throw new Error("กรุณาเลือกไฟล์รูปภาพ");
  if (file.size > 20 * 1024 * 1024) throw new Error("ไฟล์ต้นฉบับต้องมีขนาดไม่เกิน 20 MB");
  const preservesTransparency = ["image/png", "image/webp", "image/gif", "image/avif"].includes(file.type.toLowerCase());
  let source;
  let objectUrl = "";
  try {
    // Keep small PNG/WebP files intact so transparent product cutouts retain alpha.
    if (preservesTransparency && file.size <= 4 * 1024 * 1024) return file;

    if (typeof createImageBitmap === "function") {
      source = await createImageBitmap(file);
    } else {
      objectUrl = URL.createObjectURL(file);
      source = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = objectUrl;
      });
    }
    const scale = Math.min(1, 1600 / Math.max(source.width, source.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("เบราว์เซอร์ไม่สามารถเตรียมรูปภาพได้");
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const outputType = preservesTransparency ? "image/webp" : "image/jpeg";
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outputType, 0.88));
    if (!blob) throw new Error("แปลงรูปภาพไม่สำเร็จ กรุณาลองไฟล์อื่น");
    if (blob.size > 4 * 1024 * 1024) throw new Error("รูปภาพหลังปรับขนาดยังใหญ่เกิน 4 MB");
    return blob;
  } finally {
    source?.close?.();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export default function AdminProducts() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyProduct);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const imageInputRef = useRef(null);
  const [portalReady, setPortalReady] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/products");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "โหลดสินค้าไม่สำเร็จ");
      setItems(data.items || []);
      setCategories(data.categories || []);
      setError("");
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPortalReady(true); }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter((product) => [product.name, product.brand, product.category_name, product.slug].some((value) => String(value || "").toLowerCase().includes(term)));
  }, [items, search]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyProduct, category_id: categories[0]?.id || "" });
    setError("");
    setNotice("");
  };
  const openEdit = (product) => {
    setEditing(product);
    setForm({ ...product, category_id: String(product.category_id || ""), price: product.price ?? "" });
    setError("");
    setNotice("");
  };
  const releaseUploadedImage = async (url) => {
    const match = String(url || "").match(/^\/api\/product-images\/([0-9a-f-]{36})$/i);
    if (match) await fetch(`/api/admin/product-images/${match[1]}`, { method: "DELETE" }).catch(() => null);
  };

  const closeForm = () => {
    const originalImage = editing?.image_url || "";
    if (form.image_url && form.image_url !== originalImage) void releaseUploadedImage(form.image_url);
    setEditing(null);
    setForm(emptyProduct);
    setError("");
  };
  const updateField = (event) => {
    const { name, value, checked, type } = event.target;
    setForm((previous) => ({ ...previous, [name]: type === "checkbox" ? checked : value }));
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    const previousImage = editing?.image_url || "";
    const nextImage = form.image_url || "";
    const payload = { ...form, slug: form.slug || slugify(form.name) || `product-${Date.now()}`, category_id: Number(form.category_id), price: form.price === "" ? null : Number(form.price) };
    try {
      const response = await fetch(editing ? `/api/admin/products/${editing.id}` : "/api/admin/products", {
        method: editing ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "บันทึกสินค้าไม่สำเร็จ");
      if (previousImage && previousImage !== nextImage) void releaseUploadedImage(previousImage);
      setNotice(editing ? "บันทึกการแก้ไขสินค้าแล้ว" : "เพิ่มสินค้าแล้ว");
      closeForm();
      await load();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  const uploadImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadingImage) return;
    setUploadingImage(true);
    setError("");
    try {
      const image = await prepareProductImage(file);
      const response = await fetch("/api/admin/product-images", {
        method: "POST",
        headers: { "content-type": image.type || "image/jpeg" },
        body: image,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "อัปโหลดรูปไม่สำเร็จ");
      const previousImage = form.image_url;
      setForm((current) => ({ ...current, image_url: data.image_url }));
      if (previousImage && previousImage !== editing?.image_url) void releaseUploadedImage(previousImage);
    } catch (uploadError) {
      setError(uploadError.message || "อัปโหลดรูปไม่สำเร็จ");
    } finally {
      setUploadingImage(false);
    }
  };

  const remove = async (product) => {
    if (!window.confirm(`ต้องการลบ “${product.name}” ใช่ไหม?`)) return;
    setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/products/${product.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "ลบสินค้าไม่สำเร็จ");
      setNotice(`ลบ ${product.name} แล้ว`);
      await load();
    } catch (removeError) { setError(removeError.message); }
  };

  return (
    <AdminShell title="จัดการสินค้า" eyebrow="PRODUCT CATALOG">
      <div className="admin-toolbar">
        <div className="admin-search"><span><AdminIcon name="search" size={17} /></span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ค้นหาชื่อ แบรนด์ หรือหมวดหมู่" aria-label="ค้นหาสินค้า" /></div>
        <button className="admin-primary-button" type="button" onClick={openCreate}><AdminIcon name="add" size={17} /> เพิ่มสินค้า</button>
      </div>
      {error && <div className="admin-alert error">{error}</div>}
      {notice && <div className="admin-alert success">{notice}</div>}
      <section className="admin-panel admin-table-panel">
        <div className="admin-panel-heading"><div><div className="admin-eyebrow">CATALOG</div><h2>รายการสินค้า</h2></div><span className="admin-count-pill">{filtered.length} รายการ</span></div>
        <div className="admin-table-wrap"><table className="admin-table admin-product-table"><thead><tr><th>สินค้า</th><th>หมวดหมู่</th><th>ราคา</th><th>สถานะ</th><th aria-label="การจัดการ" /></tr></thead><tbody>
          {filtered.map((product) => <tr key={product.id}>
            <td><div className="admin-product-cell"><img src={product.image_url || "/images/products/unknow.png"} alt="" /><div><strong>{product.name}</strong><small>{product.brand || product.slug}</small></div></div></td>
            <td>{product.category_name || "—"}</td>
            <td>{product.price === null ? "ไม่ระบุ" : `฿${Number(product.price).toLocaleString("th-TH")}`}</td>
            <td><span className={`admin-status ${product.is_active ? "success" : "neutral"}`}>{product.is_active ? "เปิดขาย" : "ซ่อน"}</span></td>
            <td><div className="admin-row-actions"><button type="button" onClick={() => openEdit(product)}>แก้ไข</button><button type="button" className="danger" onClick={() => remove(product)}>ลบ</button></div></td>
          </tr>)}
          {!loading && filtered.length === 0 && <tr><td colSpan="5" className="admin-empty">ไม่พบสินค้า</td></tr>}
          {loading && <tr><td colSpan="5" className="admin-empty">กำลังโหลดสินค้า…</td></tr>}
        </tbody></table></div>
      </section>

      {portalReady && (editing || form !== emptyProduct) && createPortal(<div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}>
        <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
          <div className="admin-modal-head"><div><div className="admin-eyebrow">PRODUCT DETAILS</div><h2 id="product-modal-title">{editing ? "แก้ไขสินค้า" : "เพิ่มสินค้าใหม่"}</h2></div><button type="button" className="admin-icon-button" onClick={closeForm} aria-label="ปิด"><AdminIcon name="close" size={17} /></button></div>
          <form onSubmit={save} className="admin-product-form">
            <label>ชื่อสินค้า<input name="name" value={form.name} onChange={updateField} required /></label>
            <label>Slug<input name="slug" value={form.slug} onChange={updateField} onBlur={() => { if (!form.slug) setForm((prev) => ({ ...prev, slug: slugify(prev.name) || `product-${Date.now()}` })); }} required /></label>
            <div className="admin-form-row"><label>แบรนด์<input name="brand" value={form.brand || ""} onChange={updateField} /></label><label>หมวดหมู่<select name="category_id" value={form.category_id} onChange={updateField} required><option value="">เลือกหมวดหมู่</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label></div>
            <div className="admin-form-row"><label>ราคา (บาท)<input name="price" type="number" min="0" step="0.01" value={form.price ?? ""} onChange={updateField} /></label><label>ลิงก์สินค้า<input name="product_url" type="url" value={form.product_url || ""} onChange={updateField} placeholder="https://…" /></label></div>
            <div className="admin-image-upload">
              <div className="admin-upload-preview">
                <img src={form.image_url || "/images/products/unknow.png"} alt="ตัวอย่างรูปสินค้า" />
                <div><strong>{form.image_url ? "มีรูปสินค้าแล้ว" : "ยังไม่ได้เลือกรูป"}</strong><small>รองรับ JPG, PNG และ WebP · พื้นหลังโปร่งใสของ PNG/WebP จะคงเดิม</small></div>
                <button type="button" className="admin-secondary-button" onClick={() => imageInputRef.current?.click()} disabled={uploadingImage}>
                  {uploadingImage ? "กำลังอัปโหลด…" : form.image_url ? "เปลี่ยนรูป" : "เลือกรูปภาพ"}
                </button>
                <input ref={imageInputRef} className="admin-file-input" type="file" accept="image/*" onChange={uploadImage} />
              </div>
            </div>
            <label>จุดเด่นสำหรับแนะนำ<input name="recommendation_focus" value={form.recommendation_focus || ""} onChange={updateField} /></label>
            <label>รายละเอียด<textarea name="description" value={form.description || ""} onChange={updateField} rows="4" /></label>
            <label className="admin-checkbox-label"><input name="is_active" type="checkbox" checked={Boolean(form.is_active)} onChange={updateField} /> แสดงสินค้าบนเว็บไซต์</label>
            {error && <div className="admin-alert error">{error}</div>}
            <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={closeForm}>ยกเลิก</button><button type="submit" className="admin-primary-button" disabled={saving}>{saving ? "กำลังบันทึก…" : "บันทึกสินค้า"}</button></div>
          </form>
        </section>
      </div>, document.body)}
    </AdminShell>
  );
}
