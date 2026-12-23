import { query } from "../../../lib/db";

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.status(405).end();
    return;
  }
  const id = String(request.query.id || "");
  try {
    const { rows } = await query("SELECT content_type, image_data FROM product_images WHERE id = $1::uuid", [id]);
    if (!rows.length) {
      response.status(404).end();
      return;
    }
    response.setHeader("Content-Type", rows[0].content_type);
    response.setHeader("Content-Length", rows[0].image_data.length);
    response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    response.status(200).send(rows[0].image_data);
  } catch (error) {
    if (error.code === "22P02") {
      response.status(404).end();
      return;
    }
    console.error("Product image load failed:", error);
    response.status(500).end();
  }
}
