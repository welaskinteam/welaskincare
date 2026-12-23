import { getAuthenticatedIdentity } from "../../../lib/lineAuth";
import { getPool } from "../../../lib/db";

export const config = { api: { bodyParser: { sizeLimit: "512kb" } } };

function removeMedia(value) {
  const blocked = new Set(["image", "image_url", "profile_image_url", "picture", "storage_path", "base64", "data_url"]);
  if (Array.isArray(value)) return value.map(removeMedia);
  if (!value || typeof value !== "object") {
    return typeof value === "string" && value.toLowerCase().startsWith("data:image/") ? null : value;
  }
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !blocked.has(key.toLowerCase()))
    .map(([key, item]) => [key, removeMedia(item)]));
}

function error(response, status, code, message) {
  response.status(status).json({ success: false, error: { code, message } });
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    error(response, 405, "METHOD_NOT_ALLOWED", "POST only");
    return;
  }

  try {
    const identity = await getAuthenticatedIdentity(request);
    if (!identity) {
      error(response, 401, "UNAUTHORIZED", "LINE or Google authentication is invalid or expired");
      return;
    }

    const body = request.body && typeof request.body === "object" ? request.body : {};
    const session = body.session && typeof body.session === "object" ? body.session : {};
    const payload = removeMedia(body);
    const pool = getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const customer = await client.query(`
        INSERT INTO customers (provider, provider_user_id, email, display_name, picture_url, email_verified, last_seen_at)
        VALUES ($1, $2, $3, $4, $5, $6, NOW())
        ON CONFLICT (provider, provider_user_id) DO UPDATE SET
          email = EXCLUDED.email, display_name = EXCLUDED.display_name,
          picture_url = EXCLUDED.picture_url, email_verified = EXCLUDED.email_verified,
          last_seen_at = NOW(), updated_at = NOW()
        RETURNING id
      `, [identity.provider, identity.providerUserId, identity.email, identity.displayName, identity.pictureUrl, identity.emailVerified]);

      const saved = await client.query(`
        INSERT INTO skin_analysis_sessions
          (session_uuid, customer_id, status, source, model_version, inference_ms,
           failure_code, failure_message, analysis_payload, completed_at)
        VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9::jsonb,
                CASE WHEN $3 IN ('completed', 'failed', 'cancelled') THEN NOW() ELSE NULL END)
        RETURNING id, session_uuid, created_at
      `, [session.session_uuid || null, customer.rows[0].id, session.status || "completed", session.source || null,
        session.model_version || null, Number.isFinite(Number(session.inference_ms)) ? Number(session.inference_ms) : null,
        session.failure_code || null, session.failure_message || null, JSON.stringify(payload)]);
      await client.query("COMMIT");
      response.status(201).json({ success: true, data: saved.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Skin analysis database save failed:", error);
    errorResponse(response, error);
  }
}

function errorResponse(response) {
  error(response, 500, "DATABASE_ERROR", "Unable to save skin analysis");
}
