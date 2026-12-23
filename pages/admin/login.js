import { useState } from "react";
import { useRouter } from "next/router";
import AdminIcon from "../../components/admin/AdminIcon";

export default function AdminLogin() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "เข้าสู่ระบบไม่สำเร็จ");
      router.replace("/admin");
    } catch (loginError) {
      setError(loginError.message || "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="admin-login-page">
      <section className="admin-login-card">
        <div className="admin-login-brand"><img src="/icons/wela-logo.png" alt="Wela Skin" /><div><strong>WELA</strong><small>ADMIN STUDIO</small></div></div>
        <div className="admin-login-eyebrow">พื้นที่สำหรับผู้ดูแลระบบ</div>
        <h1>ยินดีต้อนรับกลับ</h1>
        <p className="admin-login-subtitle">เข้าสู่ระบบเพื่อจัดการสินค้าและดูแลข้อมูลลูกค้า</p>
        <form onSubmit={submit} className="admin-login-form">
          <label htmlFor="admin-username">รหัสผู้ดูแล</label>
          <input
            id="admin-username"
            name="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            required
          />
          <label htmlFor="admin-password">รหัสผ่าน</label>
          <input
            id="admin-password"
            name="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
          {error && <div className="admin-alert error">{error}</div>}
          <button type="submit" disabled={busy}>{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
        </form>
        <div className="admin-login-note"><AdminIcon name="shield" size={15} /> บัญชีนี้สำหรับผู้ดูแลระบบเท่านั้น</div>
      </section>
      <div className="admin-login-decor decor-one" />
      <div className="admin-login-decor decor-two" />
    </main>
  );
}
