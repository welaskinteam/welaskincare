import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import AdminShell from "../../../components/admin/AdminShell";
import { verifyAdminRequest } from "../../../lib/adminAuth";
import { getScoreLabel, getWeightedSkinScore, metricToScore } from "../../../services/skinScore.mjs";

export async function getServerSideProps({ req }) {
  return verifyAdminRequest(req)
    ? { props: {} }
    : { redirect: { destination: "/admin/login", permanent: false } };
}

const dateTime = (value) => value
  ? new Date(value).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })
  : "—";
const labels = {
  male: "ชาย", female: "หญิง", dry: "ผิวแห้ง", normal: "ผิวธรรมดา", oily: "ผิวมัน",
  combination: "ผิวผสม", sensitive: "ผิวบอบบาง", papule: "ตุ่มสิว", pustule: "สิวอักเสบ",
  blackhead: "สิวหัวดำ", whitehead: "สิวหัวขาว", acne: "สิว", wrinkle: "ริ้วรอย",
  redness: "รอยแดง", pigmentation: "จุดด่างดำ", hydration: "เพิ่มความชุ่มชื้น",
};
const readable = (value) => {
  if (value === null || value === undefined || value === "") return "ไม่ได้ระบุ";
  if (typeof value !== "string") return String(value);
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return labels[key] || value.replace(/[_-]+/g, " ");
};
const asList = (value) => Array.isArray(value) ? value : [];
const percentage = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return `${Math.round(number <= 1 ? number * 100 : number)}%`;
};
const formatMetric = (value) => {
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString("th-TH", { maximumFractionDigits: 1 })
    : "—";
};

function AnalysisDetails({ analysis }) {
  const payload = analysis.analysis_payload || {};
  const questionnaire = payload.questionnaire || payload.inputs || {};
  const result = payload.result || payload.analysis_result || {};
  const recommendations = asList(payload.recommendations || payload.product_recommendations);
  const detections = asList(result.detections || payload.detections);
  const skinType = result.skin_type?.class_name || result.detected_skin_type || questionnaire.skin_type;
  const features = result.skin_features || {};
  const score = getWeightedSkinScore(result).score;
  const acneAliases = new Set(["acne", "blackhead", "blackheads", "whitehead", "whiteheads", "pimple", "pimples", "papule", "papules", "pustule", "pustules"]);
  const acneCount = detections.filter((item) => acneAliases.has(String(item.class_name || item.condition || "").trim().toLowerCase().replace(/[\s-]+/g, "_"))).length;
  const metric = (...values) => values.find((value) => value !== null && value !== undefined);
  const analysisMetrics = [
    { label: "สิว", score: Math.max(0, 10 - acneCount) },
    { label: "รูขุมขน", score: metricToScore(metric(result.pore_ratio, features.pore_ratio), { inverse: true }) },
    { label: "ความสม่ำเสมอ", score: metricToScore(metric(result.skin_evenness?.score, result.skin_evenness, features.skin_evenness?.score, features.skin_evenness)) },
    { label: "ความเรียบเนียน", score: metricToScore(metric(result.smoothness?.score, result.smoothness, features.smoothness?.score, features.smoothness)) },
    { label: "รอยแดง", score: metricToScore(metric(result.redness_ratio, features.redness_ratio), { inverse: true }) },
    { label: "ความโกลว์", score: metricToScore(metric(result.glow?.score, result.glow, features.glow?.score, features.glow)) },
    { label: "ความสะอาด", score: metricToScore(metric(result.skin_cleanliness?.score, result.skin_cleanliness, result.cleanliness?.score, result.cleanliness, features.cleanliness?.score, features.cleanliness)) },
  ];
  const scoreLabel = score >= 90 ? "ดีเยี่ยม" : score >= 70 ? "ดี" : score >= 50 ? "ปานกลาง" : "ควรดูแล";
  const concerns = asList(questionnaire.concerns)
    .map((item) => typeof item === "object" ? item.name || item.slug : item).filter(Boolean);
  const goals = asList(questionnaire.goals || questionnaire.goal)
    .map((item) => typeof item === "object" ? item.name || item.slug : item).filter(Boolean);
  const consent = payload.consent || {};

  return (
    <details className="admin-analysis-item">
      <summary>
        <span className={`admin-status ${analysis.status === "completed" ? "success" : "neutral"}`}>{analysis.status}</span>
        <strong>วิเคราะห์ #{analysis.id}</strong>
        <span>{dateTime(analysis.started_at)}</span>
        <i>รายละเอียด +</i>
      </summary>
      <div className="admin-analysis-body">
        <div className="admin-analysis-metrics">
          <div><small>รุ่นโมเดล</small><strong>{analysis.model_version || "—"}</strong></div>
          <div><small>เวลาวิเคราะห์</small><strong>{analysis.inference_ms ? `${formatMetric(analysis.inference_ms)} ms` : "—"}</strong></div>
          <div><small>ตรวจพบ</small><strong>{detections.length} รายการ</strong></div>
          <div><small>คำแนะนำสินค้า</small><strong>{recommendations.length} รายการ</strong></div>
        </div>
        {analysis.failure_message && <div className="admin-alert error">{analysis.failure_code ? `${analysis.failure_code}: ` : ""}{analysis.failure_message}</div>}

        <div className="admin-analysis-readable-grid">
          <section className="admin-analysis-info-card admin-analysis-photo-card">
            <h3>ภาพที่ใช้วิเคราะห์</h3>
            <div className="admin-analysis-photo-placeholder">
              <span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="9" r="3" /><path d="M6.5 19a5.5 5.5 0 0 1 11 0" /></svg></span>
              <strong>ไม่ได้จัดเก็บภาพใบหน้า</strong>
              <small>ระบบเก็บผลตรวจและคำแนะนำ โดยไม่บันทึกภาพต้นฉบับ</small>
            </div>
          </section>

          <section className="admin-analysis-info-card">
            <h3>ข้อมูลแบบสอบถาม</h3>
            <div className="admin-readable-facts">
              <div><small>เพศ</small><strong>{readable(questionnaire.gender)}</strong></div>
              <div><small>ช่วงอายุ</small><strong>{readable(questionnaire.age_range)}</strong></div>
              <div><small>สภาพผิวที่แจ้ง</small><strong>{readable(questionnaire.skin_type)}</strong></div>
            </div>
            <div className="admin-readable-list"><small>ปัญหาผิวที่เลือก</small><div>{concerns.length ? concerns.map((item, index) => <span className="admin-data-chip" key={`${item}-${index}`}>{readable(item)}</span>) : <span className="admin-data-muted">ไม่ได้ระบุ</span>}</div></div>
            <div className="admin-readable-list"><small>เป้าหมายการดูแลผิว</small><div>{goals.length ? goals.map((item, index) => <span className="admin-data-chip soft" key={`${item}-${index}`}>{readable(item)}</span>) : <span className="admin-data-muted">ไม่ได้ระบุ</span>}</div></div>
          </section>
        </div>

        <section className="admin-analysis-info-card admin-result-card">
          <div className="admin-analysis-section-head">
            <div><h3>ผลวิเคราะห์ผิว</h3><small>สรุปผลจากระบบวิเคราะห์ภาพ</small></div>
            <div className="admin-score-badge"><strong>{formatMetric(score)}<small>/100</small></strong><small>Skin Score</small></div>
          </div>
          <div className="admin-readable-facts result-facts">
            <div><small>ประเภทผิวที่ตรวจพบ</small><strong>{readable(skinType)}</strong></div>
            <div><small>ความเชื่อมั่น</small><strong>{percentage(result.skin_type?.confidence)}</strong></div>
            <div><small>ระดับผิว</small><strong>{scoreLabel}</strong></div>
          </div>
          {(result.analysis_summary || result.summary) && <p className="admin-analysis-summary">{result.analysis_summary || result.summary}</p>}
          <div className="admin-skin-metrics-grid">
            {analysisMetrics.map((item) => <div className="admin-skin-metric" key={item.label}>
              <span>{item.label}</span>
              <strong>{item.score === null ? "—" : `${formatMetric(item.score)}/10`}</strong>
              <small>{item.score === null ? "ไม่มีข้อมูล" : getScoreLabel(item.score)}</small>
            </div>)}
          </div>
          <div className="admin-detection-list">
            {detections.length ? detections.map((detection, index) => <div className="admin-detection-item" key={`${detection.class_name || "finding"}-${index}`}>
              <span className="admin-detection-dot" />
              <div><strong>{readable(detection.class_name || detection.condition || "ตรวจพบความผิดปกติ")}</strong><small>{detection.region ? `บริเวณ${readable(detection.region)} · ` : ""}ความเชื่อมั่น {percentage(detection.confidence)}</small></div>
              {detection.severity !== undefined && <span className="admin-detection-severity">ระดับ {formatMetric(detection.severity)}</span>}
            </div>) : <div className="admin-data-muted">ไม่พบรายการตรวจจับเพิ่มเติม</div>}
          </div>
        </section>

        <div className="admin-analysis-readable-grid">
          <section className="admin-analysis-info-card">
            <h3>ความยินยอม</h3>
            <div className="admin-consent-list">
              <div><span className={consent.image_consent ? "checked" : "unchecked"}>{consent.image_consent ? "✓" : "–"}</span><span>ยินยอมใช้ภาพเพื่อวิเคราะห์</span></div>
              <div><span className={consent.privacy_consent ? "checked" : "unchecked"}>{consent.privacy_consent ? "✓" : "–"}</span><span>ยอมรับนโยบายความเป็นส่วนตัว</span></div>
            </div>
            {consent.policy_version && <small className="admin-policy-version">นโยบายเวอร์ชัน {consent.policy_version}</small>}
          </section>

          <section className="admin-analysis-info-card">
            <h3>คำแนะนำสินค้า <span className="admin-inline-count">{recommendations.length}</span></h3>
            {recommendations.length ? <div className="admin-recommendation-list">
              {recommendations.map((product, index) => <article className="admin-recommendation-card" key={`${product.product_id || product.id || product.name}-${index}`}>
                <img src={product.image_url || "/images/products/unknow.png"} alt={product.name || "สินค้าแนะนำ"} />
                <div className="admin-recommendation-copy"><small>อันดับ {product.rank || index + 1}{product.brand ? ` · ${product.brand}` : ""}{product.category ? ` · ${product.category}` : ""}</small><strong>{product.name || product.product_name || "สินค้าแนะนำ"}</strong>{(product.recommendation_reason || product.reason) && <p>{product.recommendation_reason || product.reason}</p>}{product.price !== null && product.price !== undefined && <b>฿{Number(product.price).toLocaleString("th-TH")}</b>}</div>
              </article>)}
            </div> : <div className="admin-data-muted">ไม่มีข้อมูลคำแนะนำสินค้าในรายการนี้</div>}
          </section>
        </div>
      </div>
    </details>
  );
}

export default function AdminCustomerDetail() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!router.isReady || !router.query.id) return;
    let active = true;
    fetch(`/api/admin/customers/${router.query.id}`).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "โหลดรายละเอียดลูกค้าไม่สำเร็จ");
      if (active) setData(body);
    }).catch((loadError) => { if (active) setError(loadError.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router.isReady, router.query.id]);

  const customer = data?.customer;
  return (
    <AdminShell title={customer?.display_name || "รายละเอียดลูกค้า"} eyebrow="CUSTOMER PROFILE">
      <Link href="/admin/customers" className="admin-back-link">← กลับไปหน้ารายชื่อลูกค้า</Link>
      {error && <div className="admin-alert error">{error}</div>}
      {loading && <div className="admin-panel admin-loading">กำลังโหลดข้อมูลลูกค้า…</div>}
      {customer && <>
        <div className="admin-customer-profile">
          <section className="admin-panel admin-profile-card">
            <div className="admin-profile-main"><span className="admin-profile-avatar">{(customer.display_name || customer.email || "W").slice(0, 1).toUpperCase()}</span><div><div className="admin-eyebrow">CUSTOMER #{customer.id}</div><h2>{customer.display_name || "ไม่ระบุชื่อ"}</h2><p>{customer.email || "ไม่มีอีเมล"}</p></div></div>
            <div className="admin-profile-facts"><div><small>ช่องทางเข้าสู่ระบบ</small><strong>{customer.provider}</strong></div><div><small>ยืนยันอีเมล</small><strong>{customer.email_verified ? "ยืนยันแล้ว" : "ยังไม่ยืนยัน"}</strong></div><div><small>วันที่สมัคร</small><strong>{dateTime(customer.created_at)}</strong></div><div><small>เข้าใช้ล่าสุด</small><strong>{dateTime(customer.last_seen_at)}</strong></div></div>
            <div className="admin-profile-id"><small>บัญชีผู้ให้บริการ</small><code>{customer.provider_user_id}</code></div>
          </section>
          <section className="admin-panel admin-profile-summary"><div className="admin-eyebrow">USAGE</div><div className="admin-profile-number">{data.analyses.length}</div><strong>ประวัติวิเคราะห์</strong><p>แสดงข้อมูลล่าสุดสูงสุด 100 รายการ</p></section>
        </div>

        <section className="admin-panel admin-analysis-list">
          <div className="admin-panel-heading"><div><div className="admin-eyebrow">SKIN ANALYSIS HISTORY</div><h2>ประวัติการใช้งาน</h2></div><span className="admin-count-pill">{data.analyses.length} รายการ</span></div>
          {!data.analyses.length && <div className="admin-empty">ลูกค้ารายนี้ยังไม่มีประวัติการวิเคราะห์</div>}
          <div className="admin-analysis-items">{data.analyses.map((analysis) => <AnalysisDetails key={analysis.id} analysis={analysis} />)}</div>
        </section>
      </>}
    </AdminShell>
  );
}
