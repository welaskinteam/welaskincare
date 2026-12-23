import { randomUUID } from "crypto";
import { query } from "../../../lib/db";
import { requireAdmin } from "../../../lib/adminAuth";

export const config = { api: { bodyParser: false } };
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function readImageBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_IMAGE_BYTES) {
        request.pause();
        request.resume();
        reject(new Error("รูปภาพต้องมีขนาดไม่เกิน 4 MB"));
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function validImage(bytes, contentType) {
  if (contentType === "image/jpeg") return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === "image/png") return bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (contentType === "image/webp") return bytes.length > 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  return false;
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!requireAdmin(request, response)) return;
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ success: false, message: "Method not allowed" });
    return;
  }

  try {
    const contentType = String(request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (!new Set(["image/jpeg", "image/png", "image/webp"]).has(contentType)) {
      response.status(415).json({ success: false, message: "รองรับไฟล์ JPG, PNG หรือ WebP" });
      return;
    }
    const image = await readImageBody(request);
    if (!image.length || !validImage(image, contentType)) {
      response.status(400).json({ success: false, message: "ไฟล์รูปภาพไม่สมบูรณ์ กรุณาเลือกไฟล์ใหม่" });
      return;
    }

    const id = randomUUID();
    await query("INSERT INTO product_images (id, content_type, image_data) VALUES ($1, $2, $3)", [id, contentType, image]);
    response.status(201).json({ success: true, image_url: `/api/product-images/${id}` });
  } catch (error) {
    console.error("Admin product image upload failed:", error);
    const tooLarge = error.message?.includes("4 MB");
    response.status(tooLarge ? 413 : 500).json({ success: false, message: tooLarge ? error.message : "อัปโหลดรูปไม่สำเร็จ" });
  }
}
