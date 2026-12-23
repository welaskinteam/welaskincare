import { useEffect, useRef, useState } from "react";
import styles from "../styles/Login.module.css";
import { initializeLiff } from "../services/liff";

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const LINE_LIFF_ID = process.env.NEXT_PUBLIC_LIFF_ID;

function GoogleIcon() {
  return (
    <img
      className={styles.googleIcon}
      src="/icons/google.svg"
      alt=""
      aria-hidden="true"
    />
  );
}

function MailIcon() {
  return (
    <svg className={styles.mailIcon} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg className={styles.phoneIcon} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M0 0h24v24H0z" fill="none" stroke="none" />
      <path fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.554 6.24L7.171 2.335c-.39-.45-1.105-.448-1.558.006L2.831 5.128c-.828.829-1.065 2.06-.586 3.047a29.2 29.2 0 0 0 13.561 13.58c.986.479 2.216.242 3.044-.587l2.808-2.813c.455-.455.456-1.174.002-1.564l-3.92-3.365c-.41-.352-1.047-.306-1.458.106l-1.364 1.366a.46.46 0 0 1-.553.088a14.56 14.56 0 0 1-5.36-5.367a.46.46 0 0 1 .088-.554l1.36-1.361c.412-.414.457-1.054.101-1.465" />
    </svg>
  );
}

function LineIcon() {
  return (
    <img
      className={styles.lineIcon}
      src="/icons/line.svg"
      alt=""
      aria-hidden="true"
    />
  );
}

export default function Login({ onGoogleSuccess }) {
  const tokenClient = useRef(null);
  const googleLoginInProgress = useRef(false);
  const [phone, setPhone] = useState("");
  const [emailMode, setEmailMode] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [lineLoading, setLineLoading] = useState(false);
  const [message, setMessage] = useState("");
  const liffClientRef = useRef(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) {
      setMessage("ยังไม่ได้ตั้งค่า Google Client ID");
      return undefined;
    }

    if (window.google?.accounts?.oauth2) {
      setGoogleReady(true);
      return undefined;
    }

    const existingScript = document.querySelector(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    const script = existingScript || document.createElement("script");

    const handleLoad = () => setGoogleReady(true);
    script.addEventListener("load", handleLoad);

    if (!existingScript) {
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    return () => script.removeEventListener("load", handleLoad);
  }, []);

  const handleLineLogin = async () => {
    if (lineLoading) return;

    setLineLoading(true);
    setMessage("");

    try {
      const liffClient = liffClientRef.current || (await initializeLiff());

      if (!liffClient || !LINE_LIFF_ID) {
        setMessage(window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
          ? "LINE LIFF ใช้งานบน localhost ไม่ได้ กรุณาทดสอบผ่าน URL ที่ตั้งไว้ใน LINE Developers"
          : "ยังไม่ได้ตั้งค่า LINE LIFF ID");
        return;
      }

      liffClientRef.current = liffClient;

      if (!liffClient.isLoggedIn()) {
        if (liffClient.isInClient()) {
          setMessage("กรุณาเปิดหน้านี้จาก LINE OA อีกครั้งเพื่อเข้าสู่ระบบ");
          return;
        }

        liffClient.login({ redirectUri: window.location.href });
        return;
      }

      const idToken = liffClient.getIDToken();
      if (!idToken) {
        setMessage("ไม่พบข้อมูลบัญชี LINE กรุณาลองใหม่อีกครั้ง");
        return;
      }

      const response = await fetch("/api/auth/line", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.user) {
        throw new Error(data?.error?.message || "LINE authentication failed");
      }

      sessionStorage.setItem(
        "wela-auth-user",
        JSON.stringify(data.user),
      );
      onGoogleSuccess({
        provider: "line",
        user: data.user,
        lineIdToken: idToken,
      });
    } catch (error) {
      console.error("LINE login failed:", error);
      setMessage("เข้าสู่ระบบด้วย LINE ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setLineLoading(false);
    }
  };

  useEffect(() => {
    let active = true;

    initializeLiff()
      .then((liffClient) => {
        if (active) {
          liffClientRef.current = liffClient;
        }
      })
      .catch((error) => {
        console.warn("LIFF initialization for Google login failed:", error);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleGoogleLogin = () => {
    if (googleLoginInProgress.current) return;

    const liffClient = liffClientRef.current;

    if (liffClient?.isInClient()) {
      const externalLoginUrl = new URL(
        window.location.pathname || "/",
        window.location.origin,
      );
      externalLoginUrl.searchParams.set("auth", "external");

      setMessage("กำลังเปิดเบราว์เซอร์เพื่อเข้าสู่ระบบด้วย Google...");
      liffClient.openWindow({
        url: externalLoginUrl.toString(),
        external: true,
      });
      return;
    }

    if (!GOOGLE_CLIENT_ID || !googleReady || !window.google?.accounts?.oauth2) {
      setMessage("ไม่สามารถเชื่อมต่อ Google ได้ในขณะนี้");
      return;
    }

    setMessage("");
    googleLoginInProgress.current = true;
    tokenClient.current = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: "openid profile email",
      callback: async (response) => {
        googleLoginInProgress.current = false;
        if (response.error) {
          setMessage("เข้าสู่ระบบด้วย Google ไม่สำเร็จ");
          return;
        }

        try {
          const userResponse = await fetch(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            { headers: { Authorization: `Bearer ${response.access_token}` } },
          );
          const user = await userResponse.json();

          sessionStorage.setItem(
            "wela-auth-user",
            JSON.stringify({ provider: "google", ...user }),
          );
          onGoogleSuccess({
            user,
            accessToken: response.access_token,
          });
        } catch (error) {
          console.error("Google profile request failed:", error);
          setMessage("ไม่สามารถโหลดข้อมูลบัญชี Google ได้");
        }
      },
    });

    try {
      tokenClient.current.requestAccessToken({ prompt: "select_account" });
    } catch (error) {
      googleLoginInProgress.current = false;
      setMessage("ไม่สามารถเปิดหน้าต่างเข้าสู่ระบบ Google ได้ กรุณาลองอีกครั้ง");
    }
  };

  const handleUnavailable = (event) => {
    event.preventDefault();
    setMessage("ฟังก์ชันนี้จะเปิดให้ใช้งานในภายหลัง");
  };

  const handleEmailLogin = async (event) => {
    event.preventDefault();
    if (emailLoading) return;
    setEmailLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.user || !data?.accessToken) {
        throw new Error(data?.message || "เข้าสู่ระบบไม่สำเร็จ");
      }
      sessionStorage.setItem("wela-auth-user", JSON.stringify({ provider: "email", ...data.user }));
      onGoogleSuccess({ provider: "email", user: data.user, accessToken: data.accessToken });
    } catch (error) {
      setMessage(error.message || "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setEmailLoading(false);
    }
  };

  return (
    <main className={styles.page}>
      <section className={styles.content}>
        <header className={styles.header}>
          <h1>{emailMode ? "เข้าสู่ระบบด้วยอีเมล" : "กรอกเบอร์โทรศัพท์มือถือ"}</h1>
          <p>{emailMode ? "กรอกอีเมลและรหัสผ่านเพื่อดำเนินการต่อ" : "รอรับรหัส OTP เพื่อยืนยันเบอร์โทรศัพท์"}</p>
        </header>

        <form className={`${styles.phoneForm} ${emailMode ? styles.emailModeForm : ""}`} onSubmit={emailMode ? handleEmailLogin : handleUnavailable}>
          {emailMode ? <>
            <label htmlFor="login-email">อีเมล</label>
            <input id="login-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required maxLength={320} />
            <label htmlFor="login-password">รหัสผ่าน</label>
            <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="กรอกรหัสผ่าน" required maxLength={256} />
            <button type="submit" disabled={emailLoading}>
              {emailLoading ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
            </button>
          </> : <>
            <label htmlFor="phone">เบอร์โทรศัพท์</label>
            <input
              id="phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="080000XXXX"
              disabled
            />
            <button type="submit" disabled>ส่งรหัส OTP</button>
          </>}
        </form>

        <div className={styles.divider} aria-hidden="true">
          <span />
          <em>Or</em>
          <span />
        </div>

        <div className={styles.alternativeActions}>
          <button
            type="button"
            className={`${styles.secondaryButton} ${styles.lineButton}`}
            onClick={handleLineLogin}
            disabled={lineLoading}
            aria-busy={lineLoading}
          >
            <LineIcon />
            <span>{lineLoading ? "กำลังเข้าสู่ระบบ..." : "Continue with LINE"}</span>
          </button>

          <button
            type="button"
            className={styles.secondaryButton}
            onClick={handleGoogleLogin}
            disabled={!GOOGLE_CLIENT_ID}
          >
            <GoogleIcon />
            <span>Continue with Google</span>
          </button>

          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => { setEmailMode((current) => !current); setMessage(""); }}
          >
            {emailMode ? <PhoneIcon /> : <MailIcon />}
            <span>{emailMode ? "Continue with Phone" : "Continue with Email"}</span>
          </button>
        </div>

        <p className={styles.message} role="status">{message}</p>

        <p className={styles.signup}>
          ยังไม่มีบัญชีใช่ไหม?{" "}
          <button type="button" onClick={handleUnavailable}>สมัครสมาชิก</button>
        </p>
      </section>
    </main>
  );
}
