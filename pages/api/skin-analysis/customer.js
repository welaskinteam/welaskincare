import { getAuthenticatedIdentity } from "../../../lib/lineAuth";
import { query } from "../../../lib/db";

function sendError(response, status, code, message) {
  response.status(status).json({ success: false, error: { code, message } });
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendError(response, 405, "METHOD_NOT_ALLOWED", "POST only");
    return;
  }

  try {
    const identity = await getAuthenticatedIdentity(request);
    if (!identity) {
      sendError(response, 401, "UNAUTHORIZED", "LINE or Google authentication is invalid or expired");
      return;
    }
    const requestedLimit = Number(request.body?.limit);
    const requestedOffset = Number(request.body?.offset);
    const limit = Number.isInteger(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 20;
    const offset = Number.isInteger(requestedOffset) ? Math.max(0, requestedOffset) : 0;
    const customerResult = await query(`
      SELECT id, provider, email, display_name, email_verified, created_at, updated_at, last_seen_at
      FROM customers WHERE provider = $1 AND provider_user_id = $2 LIMIT 1
    `, [identity.provider, identity.providerUserId]);
    if (!customerResult.rowCount) {
      sendError(response, 404, "CUSTOMER_NOT_FOUND", "Customer not found");
      return;
    }
    const customer = customerResult.rows[0];
    const countResult = await query("SELECT COUNT(*)::int AS total FROM skin_analysis_sessions WHERE customer_id = $1", [customer.id]);
    const sessionsResult = await query(`
      SELECT id, session_uuid, status, source, model_version, inference_ms,
             failure_code, failure_message, started_at, completed_at, created_at,
             updated_at, analysis_payload
      FROM skin_analysis_sessions
      WHERE customer_id = $1
      ORDER BY started_at DESC, id DESC
      LIMIT $2 OFFSET $3
    `, [customer.id, limit, offset]);
    const total = countResult.rows[0].total;
    const analyses = sessionsResult.rows.map(({ id, analysis_payload: payload, ...session }) => ({
      ...session,
      consent: payload?.consent || null,
      questionnaire: payload?.questionnaire || payload?.inputs || null,
      result: payload?.result || payload?.analysis_result || null,
      detections: payload?.result?.detections || payload?.analysis_result?.detections || [],
      recommendations: payload?.recommendations || payload?.product_recommendations || [],
    }));
    delete customer.id;
    response.status(200).json({ success: true, data: {
      customer,
      pagination: { total, limit, offset, has_more: offset + analyses.length < total },
      analyses,
    } });
  } catch (error) {
    console.error("Customer analysis database query failed:", error);
    sendError(response, 500, "DATABASE_ERROR", "Unable to load customer analysis");
  }
}
