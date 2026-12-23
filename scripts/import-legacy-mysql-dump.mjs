#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

function splitStatements(sql) {
  const statements = [];
  let start = 0;
  let quote = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === "'" && sql[i + 1] === "'") i += 1;
      else if (ch === "'") quote = false;
    } else if (ch === "'") quote = true;
    else if (ch === ";") {
      statements.push(sql.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (sql.slice(start).trim()) statements.push(sql.slice(start).trim());
  return statements;
}

function parseLiteral(text, state) {
  while (/\s/.test(text[state.i] || "")) state.i += 1;
  if (text[state.i] === "'") {
    state.i += 1;
    let value = "";
    while (state.i < text.length) {
      const ch = text[state.i++];
      if (ch === "'") {
        if (text[state.i] === "'") {
          state.i += 1;
          value += "'";
          continue;
        }
        return value;
      }
      if (ch === "\\" && state.i < text.length) {
        const next = text[state.i++];
        const escaped = { "0": "\0", b: "\b", n: "\n", r: "\r", t: "\t", Z: "\x1a" };
        value += escaped[next] ?? next;
      } else value += ch;
    }
    throw new Error("Unterminated SQL string in backup");
  }
  const start = state.i;
  while (state.i < text.length && text[state.i] !== "," && text[state.i] !== ")") state.i += 1;
  const raw = text.slice(start, state.i).trim();
  if (/^NULL$/i.test(raw)) return null;
  if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

function parseRows(text, columns) {
  const rows = [];
  const state = { i: 0 };
  while (state.i < text.length) {
    while (/[\s,]/.test(text[state.i] || "")) state.i += 1;
    if (state.i >= text.length) break;
    if (text[state.i++] !== "(") throw new Error(`Expected row at offset ${state.i}`);
    const values = [];
    while (state.i < text.length) {
      values.push(parseLiteral(text, state));
      while (/\s/.test(text[state.i] || "")) state.i += 1;
      const separator = text[state.i++];
      if (separator === ")") break;
      if (separator !== ",") throw new Error(`Expected comma at offset ${state.i}`);
    }
    if (values.length !== columns.length) throw new Error("Backup row does not match its column list");
    rows.push(Object.fromEntries(columns.map((column, i) => [column, values[i]])));
  }
  return rows;
}

function parseDump(sql) {
  const tables = new Map();
  for (const statement of splitStatements(sql)) {
    const match = statement.match(/INSERT\s+INTO\s+`([^`]+)`\s*\(([^]*?)\)\s*VALUES\s*([^]*)$/i);
    if (!match) continue;
    const [, table, columnSql, valuesSql] = match;
    const columns = [...columnSql.matchAll(/`([^`]+)`/g)].map((item) => item[1]);
    const rows = parseRows(valuesSql, columns);
    tables.set(table, [...(tables.get(table) || []), ...rows]);
  }
  return tables;
}

const bool = (value) => value === true || value === 1 || value === "1";
const dateOr = (value, fallback) => value || fallback;
function jsonValue(value) {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return value; }
}
const keyPart = (value) => value === null || value === undefined ? "null" : String(value);
const archiveKey = (row, occurrence) => row.id !== undefined
  ? String(row.id)
  : createHash("sha256").update(JSON.stringify(row)).digest("hex") + `:${occurrence}`;

async function main() {
  const dumpPath = process.argv[2];
  if (!dumpPath) throw new Error("Usage: node import-legacy-mysql-dump.mjs /path/to/localhost.sql [--dry-run]");
  const sql = await readFile(dumpPath, "utf8");
  const tables = parseDump(sql);
  const summary = Object.fromEntries([...tables].map(([name, rows]) => [name, rows.length]));
  const backupHash = createHash("sha256").update(sql).digest("hex");
  if (process.argv.includes("--dry-run")) {
    console.log(JSON.stringify({ backup_sha256: backupHash, table_counts: summary }, null, 2));
    return;
  }

  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS legacy_backup_records (
        table_name TEXT NOT NULL,
        record_key TEXT NOT NULL,
        data JSONB NOT NULL,
        imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (table_name, record_key)
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS legacy_backup_imports (
        source_sha256 TEXT PRIMARY KEY,
        table_counts JSONB NOT NULL,
        imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    for (const [table, rows] of tables) {
      const occurrences = new Map();
      for (const row of rows) {
        const signature = JSON.stringify(row);
        const occurrence = (occurrences.get(signature) || 0) + 1;
        occurrences.set(signature, occurrence);
        await client.query(
          `INSERT INTO legacy_backup_records (table_name, record_key, data)
           VALUES ($1, $2, $3::jsonb)
           ON CONFLICT (table_name, record_key) DO UPDATE SET data = EXCLUDED.data, imported_at = NOW()`,
          [table, archiveKey(row, occurrence), JSON.stringify(row)],
        );
      }
    }

    const categoryIds = new Map();
    for (const row of tables.get("product_categories") || []) {
      const result = await client.query(
        `INSERT INTO product_categories (name) VALUES ($1)
         ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [row.name],
      );
      categoryIds.set(Number(row.id), result.rows[0].id);
    }

    const productIds = new Map();
    for (const row of tables.get("products") || []) {
      const categoryId = categoryIds.get(Number(row.category_id));
      if (!categoryId) throw new Error(`Missing category ${row.category_id} for a product`);
      const result = await client.query(
        `INSERT INTO products
           (name, slug, brand, description, recommendation_focus, price, image_url, product_url,
            category_id, is_active, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (slug) DO NOTHING RETURNING id`,
        [row.name, row.slug, row.brand, row.description, row.recommendation_focus,
          row.price ?? 0, row.image_url, row.product_url, categoryId, bool(row.is_active),
          row.created_at, row.updated_at],
      );
      const product = result.rows[0] || (await client.query("SELECT id FROM products WHERE slug = $1", [row.slug])).rows[0];
      productIds.set(Number(row.id), product.id);
    }

    const customerIds = new Map();
    for (const row of tables.get("customers") || []) {
      const createdAt = dateOr(row.created_at, new Date().toISOString());
      const result = await client.query(
        `INSERT INTO customers
           (provider, provider_user_id, email, display_name, email_verified, created_at, updated_at, last_seen_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (provider, provider_user_id) DO UPDATE SET
           email = COALESCE(customers.email, EXCLUDED.email),
           display_name = COALESCE(customers.display_name, EXCLUDED.display_name),
           email_verified = customers.email_verified OR EXCLUDED.email_verified,
           created_at = LEAST(customers.created_at, EXCLUDED.created_at),
           updated_at = GREATEST(customers.updated_at, EXCLUDED.updated_at),
           last_seen_at = GREATEST(customers.last_seen_at, EXCLUDED.last_seen_at)
         RETURNING id`,
        [row.provider, row.provider_user_id, row.email, row.display_name, bool(row.email_verified),
          createdAt, dateOr(row.updated_at, createdAt), dateOr(row.last_seen_at, createdAt)],
      );
      customerIds.set(Number(row.id), result.rows[0].id);
    }

    const byAnalysis = (table) => {
      const grouped = new Map();
      for (const row of tables.get(table) || []) {
        const key = Number(row.analysis_id);
        grouped.set(key, [...(grouped.get(key) || []), row]);
      }
      return grouped;
    };
    const consents = byAnalysis("skin_analysis_consents");
    const detections = byAnalysis("skin_analysis_detections");
    const inputs = byAnalysis("skin_analysis_inputs");
    const recommendations = byAnalysis("skin_analysis_recommendations");
    const results = byAnalysis("skin_analysis_results");
    const inputConcerns = tables.get("skin_analysis_input_concerns") || [];
    const inputGoals = tables.get("skin_analysis_input_goals") || [];
    const analysisRows = tables.get("skin_analysis_sessions") || [];
    const sessionIds = new Map();
    for (const row of analysisRows) {
      const customerId = row.customer_id == null ? null : customerIds.get(Number(row.customer_id)) || null;
      const sessionUuid = row.session_uuid;
      const inputRows = inputs.get(Number(row.id)) || [];
      const questionnaire = inputRows.map((input) => ({
        ...input,
        raw_answers: jsonValue(input.raw_answers),
        concerns: inputConcerns.filter((item) => Number(item.analysis_input_id) === Number(input.id)),
        goals: inputGoals.filter((item) => Number(item.analysis_input_id) === Number(input.id)),
      }));
      const resultRows = results.get(Number(row.id)) || [];
      const latestResult = resultRows.at(-1) || null;
      const sourceRecommendations = recommendations.get(Number(row.id)) || [];
      const mappedRecommendations = sourceRecommendations.map((item) => ({
        ...item,
        product_id: item.product_id == null ? null : productIds.get(Number(item.product_id)) || null,
        name: item.product_name_snapshot,
        brand: item.product_brand_snapshot,
      }));
      const payload = {
        consent: (consents.get(Number(row.id)) || []).at(-1) || null,
        questionnaire: questionnaire.length === 1 ? questionnaire[0] : questionnaire,
        inputs: questionnaire,
        result: latestResult ? { ...latestResult, raw_result: jsonValue(latestResult.raw_result) } : null,
        detections: detections.get(Number(row.id)) || [],
        recommendations: mappedRecommendations,
        legacy: {
          session: row,
          consents: consents.get(Number(row.id)) || [],
          detections: detections.get(Number(row.id)) || [],
          inputs: questionnaire,
          recommendations: sourceRecommendations,
          results: resultRows.map((item) => ({ ...item, raw_result: jsonValue(item.raw_result) })),
        },
      };
      const session = await client.query(
        `INSERT INTO skin_analysis_sessions
           (session_uuid, customer_id, status, source, model_version, inference_ms,
            failure_code, failure_message, analysis_payload, started_at, completed_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13)
         ON CONFLICT (session_uuid) DO NOTHING RETURNING id`,
        [sessionUuid, customerId, row.status || "completed", row.source, row.model_version,
          row.inference_ms, row.failure_code, row.failure_message, JSON.stringify(payload),
          row.started_at, row.completed_at, row.created_at, row.updated_at],
      );
      const current = session.rows[0] || (await client.query(
        "SELECT id FROM skin_analysis_sessions WHERE session_uuid = $1", [sessionUuid],
      )).rows[0];
      sessionIds.set(Number(row.id), current.id);
    }

    for (const table of ["customers", "products", "product_categories", "skin_analysis_sessions"]) {
      const result = await client.query(
        `SELECT setval(pg_get_serial_sequence($1, 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM ${table}), 1), 1), true)`,
        [table],
      );
      void result;
    }
    await client.query(
      `INSERT INTO legacy_backup_imports (source_sha256, table_counts)
       VALUES ($1, $2::jsonb) ON CONFLICT (source_sha256) DO UPDATE SET table_counts = EXCLUDED.table_counts`,
      [backupHash, JSON.stringify(summary)],
    );
    const targetCounts = {};
    for (const table of ["customers", "product_categories", "products", "skin_analysis_sessions", "legacy_backup_records"]) {
      const result = await client.query(`SELECT COUNT(*)::int AS count FROM ${table}`);
      targetCounts[table] = result.rows[0].count;
    }
    await client.query("COMMIT");
    console.log(JSON.stringify({
      imported_backup_sha256: backupHash,
      source_table_counts: summary,
      imported_customers: customerIds.size,
      imported_products: productIds.size,
      imported_categories: categoryIds.size,
      imported_analysis_sessions: sessionIds.size,
      archived_rows: [...tables.values()].reduce((total, rows) => total + rows.length, 0),
      target_table_counts_after_import: targetCounts,
    }, null, 2));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
