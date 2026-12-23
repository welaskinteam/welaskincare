import { apiFetch } from "./api";

export async function analyzeSkin({
  image,
}) {
  if (!(image instanceof Blob)) throw new Error("กรุณาเลือกรูปภาพก่อนวิเคราะห์");
  const data = new FormData();

  // The browser calls our Next.js proxy, which forwards the upload to the
  // Skin Condition API server-side and avoids the external API's CORS policy.
  data.append("image", image);

  const response = await apiFetch("/api/skin-condition/predict", {
    method: "POST",
    body: data,
    signal: AbortSignal.timeout(60000),
  });
  if (response?.detail || response?.error || response?.success === false) {
    const serverMessage = response.detail || response.error?.message || response.error;
    throw new Error(
      typeof serverMessage === "string"
        ? serverMessage
        : "ไม่สามารถรับผลวิเคราะห์ได้ กรุณาลองส่งรูปใหม่",
    );
  }
  return normalizeSkinResult(response);
}

export async function saveSkinAnalysis(payload, auth) {
  const accessToken = typeof auth === "string" ? auth : auth?.accessToken;
  const lineIdToken = auth?.provider === "line" ? auth.lineIdToken : null;

  if (!accessToken && !lineIdToken) {
    throw new Error("ไม่พบการยืนยันตัวตนของผู้ใช้");
  }

  const headers = { "content-type": "application/json" };
  if (lineIdToken) {
    headers["x-line-id-token"] = lineIdToken;
  } else {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch("/api/skin-analysis/create", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error?.message || "ไม่สามารถบันทึกผลวิเคราะห์ได้");
  }

  return data;
}

export function normalizeSkinResult(response) {
  const data = response?.data ?? response?.result ?? response ?? {};
  const rawType = data.skin_type;
  const className = typeof rawType === "string" ? rawType : rawType?.class_name ?? rawType?.skin_type ?? null;
  return {
    ...data,
    skin_type: { ...(rawType && typeof rawType === "object" ? rawType : {}), class_name: typeof className === "string" ? className : null },
    detections: Array.isArray(data.detections) ? data.detections.filter(item => item && typeof item === "object").map(item => ({ ...item, class_name: item.class_name ?? item.condition ?? null })) : [],
    inference_ms: Number.isFinite(Number(data.inference_ms)) ? Number(data.inference_ms) : 0,
    product_recommendations: Array.isArray(data.product_recommendations) ? data.product_recommendations : [],
  };
}
