import Link from "next/link";
import { useRouter } from "next/router";
import AdminIcon from "./AdminIcon";

const navigation = [
  { href: "/admin", label: "ภาพรวม", icon: "grid" },
  { href: "/admin/products", label: "สินค้า", icon: "product" },
  { href: "/admin/routine-sets", label: "Routine Sets", icon: "routine" },
  { href: "/admin/customers", label: "ลูกค้า", icon: "customers" },
];

export default function AdminShell({ title, eyebrow, children }) {
  const router = useRouter();
  const activePath = router.pathname;

  const logout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" }).catch(() => null);
    router.replace("/admin/login");
  };

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link href="/admin" className="admin-brand">
          <img className="admin-logo-image" src="/icons/wela-logo.png" alt="Wela Skin" />
          <span><strong>WELA</strong><small>ADMIN STUDIO</small></span>
        </Link>
        <div className="admin-nav-label">จัดการระบบ</div>
        <nav className="admin-nav" aria-label="เมนูหลังบ้าน">
          {navigation.map((item) => {
            const active = item.href === "/admin"
              ? activePath === "/admin"
              : activePath.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={`admin-nav-item${active ? " active" : ""}`}>
                <AdminIcon name={item.icon} size={19} />{item.label}
              </Link>
            );
          })}
        </nav>
        <div className="admin-sidebar-foot">
          <span className="admin-sidebar-foot-dot" /> ระบบจัดการ Wela Skin
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-breadcrumb">Wela Skin <span>/</span> หลังบ้าน</div>
          <div className="admin-topbar-actions">
            <span className="admin-online"><i /> ออนไลน์</span>
            <button type="button" className="admin-logout" onClick={logout}>ออกจากระบบ</button>
          </div>
        </header>
        <section className="admin-page-heading">
          <div>
            {eyebrow && <div className="admin-eyebrow">{eyebrow}</div>}
            <h1>{title}</h1>
          </div>
        </section>
        <div className="admin-content">{children}</div>
      </main>
    </div>
  );
}
