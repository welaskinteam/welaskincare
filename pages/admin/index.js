import { useEffect, useState } from "react";
import AdminShell from "../../components/admin/AdminShell";
import AdminIcon from "../../components/admin/AdminIcon";
import { verifyAdminRequest } from "../../lib/adminAuth";

export async function getServerSideProps({ req }) {
  return verifyAdminRequest(req)
    ? { props: {} }
    : { redirect: { destination: "/admin/login", permanent: false } };
}

const number = (value) => new Intl.NumberFormat("th-TH").format(Number(value || 0));
const dateTime = (value) => value ? new Date(value).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function AdminOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/overview").then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "โหลดข้อมูลไม่สำเร็จ");
      setData(body);
    }).catch((loadError) => setError(loadError.message));
  }, []);

  const stats = data?.stats || {};
  const activity = data?.activity || [];
  const maxActivity = Math.max(1, ...activity.map((item) => Number(item.count)));

  return (
    <AdminShell title="ภาพรวมระบบ" eyebrow="DASHBOARD">
      {error && <div className="admin-alert error">{error}</div>}
      <div className="admin-stat-grid">
        <article className="admin-stat-card"><div className="admin-stat-icon rose"><AdminIcon name="customers" /></div><div className="admin-stat-label">ลูกค้าทั้งหมด</div><strong>{data ? number(stats.customers) : "—"}</strong><small>บัญชีที่เคยเข้าใช้งาน</small></article>
        <article className="admin-stat-card"><div className="admin-stat-icon peach"><AdminIcon name="product" /></div><div className="admin-stat-label">สินค้าที่เปิดขาย</div><strong>{data ? `${number(stats.active_products)} / ${number(stats.products)}` : "—"}</strong><small>รายการที่แสดงบนเว็บไซต์</small></article>
        <article className="admin-stat-card"><div className="admin-stat-icon green"><AdminIcon name="chart" /></div><div className="admin-stat-label">การวิเคราะห์ทั้งหมด</div><strong>{data ? number(stats.analyses) : "—"}</strong><small>ประวัติการวิเคราะห์ผิว</small></article>
        <article className="admin-stat-card"><div className="admin-stat-icon cream"><AdminIcon name="arrow" /></div><div className="admin-stat-label">วิเคราะห์ใน 7 วัน</div><strong>{data ? number(stats.analyses_7d) : "—"}</strong><small>กิจกรรมช่วงสัปดาห์ล่าสุด</small></article>
      </div>

      <div className="admin-dashboard-grid">
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><div className="admin-eyebrow">ACTIVITY</div><h2>การใช้งาน 7 วันล่าสุด</h2></div></div>
          <div className="admin-chart" aria-label="จำนวนการวิเคราะห์รายวัน">
            {activity.map((item) => (
              <div className="admin-chart-column" key={item.day}>
                <strong>{number(item.count)}</strong>
                <div className="admin-chart-track"><i style={{ height: `${Math.max(5, Number(item.count) / maxActivity * 100)}%` }} /></div>
                <small>{new Date(item.day).toLocaleDateString("th-TH", { weekday: "short" })}</small>
              </div>
            ))}
            {!data && <div className="admin-loading">กำลังโหลดข้อมูล…</div>}
          </div>
        </section>
        <section className="admin-panel admin-quick-panel">
          <div className="admin-eyebrow">QUICK ACTIONS</div><h2>จัดการระบบ</h2>
          <a className="admin-quick-action" href="/admin/products"><span><AdminIcon name="product" /></span><div><strong>จัดการสินค้า</strong><small>เพิ่มหรือแก้ไขรายการสินค้า</small></div><b><AdminIcon name="arrow" size={17} /></b></a>
          <a className="admin-quick-action" href="/admin/customers"><span><AdminIcon name="customers" /></span><div><strong>ดูลูกค้า</strong><small>ค้นหาลูกค้าและประวัติใช้งาน</small></div><b><AdminIcon name="arrow" size={17} /></b></a>
        </section>
      </div>

      <section className="admin-panel admin-recent-panel">
        <div className="admin-panel-heading"><div><div className="admin-eyebrow">LATEST ACTIVITY</div><h2>รายการวิเคราะห์ล่าสุด</h2></div><a href="/admin/customers">ดูลูกค้าทั้งหมด →</a></div>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>ลูกค้า</th><th>ช่องทาง</th><th>สถานะ</th><th>วันที่</th></tr></thead><tbody>
          {(data?.recentAnalyses || []).map((item) => <tr key={item.id}><td><strong>{item.display_name || item.email || "ลูกค้าไม่ระบุชื่อ"}</strong><small>{item.email || `Analysis #${item.id}`}</small></td><td>{item.provider || "—"}</td><td><span className={`admin-status ${item.status === "completed" ? "success" : "neutral"}`}>{item.status}</span></td><td>{dateTime(item.started_at)}</td></tr>)}
          {data && !data.recentAnalyses.length && <tr><td colSpan="4" className="admin-empty">ยังไม่มีประวัติการวิเคราะห์</td></tr>}
          {!data && <tr><td colSpan="4" className="admin-empty">กำลังโหลดข้อมูล…</td></tr>}
        </tbody></table></div>
      </section>
    </AdminShell>
  );
}
