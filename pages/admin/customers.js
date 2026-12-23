import { useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "../../components/admin/AdminShell";
import AdminIcon from "../../components/admin/AdminIcon";
import { verifyAdminRequest } from "../../lib/adminAuth";

export async function getServerSideProps({ req }) {
  return verifyAdminRequest(req) ? { props: {} } : { redirect: { destination: "/admin/login", permanent: false } };
}

const dateTime = (value) => value ? new Date(value).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function AdminCustomers() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const limit = 25;

  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(0); }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({ search, limit: String(limit), offset: String(page * limit) });
    fetch(`/api/admin/customers?${params}`).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "โหลดรายชื่อลูกค้าไม่สำเร็จ");
      if (active) { setItems(data.items || []); setTotal(data.total || 0); setError(""); }
    }).catch((loadError) => { if (active) setError(loadError.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, page]);

  return (
    <AdminShell title="ข้อมูลลูกค้า" eyebrow="CUSTOMER DIRECTORY">
      <div className="admin-toolbar">
        <div className="admin-search"><span><AdminIcon name="search" size={17} /></span><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="ค้นหาชื่อ อีเมล หรือบัญชีผู้ใช้" aria-label="ค้นหาลูกค้า" /></div>
        <div className="admin-count-pill">ลูกค้าทั้งหมด {total.toLocaleString("th-TH")} คน</div>
      </div>
      {error && <div className="admin-alert error">{error}</div>}
      <section className="admin-panel admin-table-panel">
        <div className="admin-panel-heading"><div><div className="admin-eyebrow">CUSTOMERS</div><h2>รายชื่อลูกค้า</h2></div><span className="admin-count-pill">หน้า {page + 1}</span></div>
        <div className="admin-table-wrap"><table className="admin-table admin-customer-table"><thead><tr><th>ลูกค้า</th><th>ช่องทาง</th><th>การวิเคราะห์</th><th>เข้าใช้ล่าสุด</th><th /></tr></thead><tbody>
          {items.map((customer) => <tr key={customer.id}>
            <td><div className="admin-customer-cell"><span className="admin-avatar">{(customer.display_name || customer.email || "W").slice(0, 1).toUpperCase()}</span><div><strong>{customer.display_name || "ไม่ระบุชื่อ"}</strong><small>{customer.email || customer.provider_user_id}</small></div></div></td>
            <td><span className={`admin-provider ${customer.provider}`}>{customer.provider}</span>{customer.email_verified && <small className="admin-verified">ยืนยันแล้ว</small>}</td>
            <td><strong>{customer.analysis_count}</strong> ครั้ง</td>
            <td>{dateTime(customer.last_seen_at)}</td>
            <td><Link className="admin-table-link" href={`/admin/customers/${customer.id}`}>รายละเอียด →</Link></td>
          </tr>)}
          {!loading && !items.length && <tr><td colSpan="5" className="admin-empty">ไม่พบข้อมูลลูกค้า</td></tr>}
          {loading && <tr><td colSpan="5" className="admin-empty">กำลังโหลดข้อมูล…</td></tr>}
        </tbody></table></div>
        <div className="admin-pagination"><span>แสดง {items.length ? page * limit + 1 : 0}–{Math.min((page + 1) * limit, total)} จาก {total}</span><div><button type="button" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>ก่อนหน้า</button><button type="button" disabled={(page + 1) * limit >= total} onClick={() => setPage((value) => value + 1)}>ถัดไป</button></div></div>
      </section>
    </AdminShell>
  );
}
