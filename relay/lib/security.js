import crypto from "node:crypto";

/**
 * Constant-time string comparison that never leaks length mismatches or throws.
 */
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verify Meta's X-Hub-Signature-256 header against the raw request Buffer.
 * Header format: "sha256=<64-hex-chars>"
 */
export function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!Buffer.isBuffer(rawBody) || !signatureHeader || !appSecret) return false;
  if (typeof signatureHeader !== "string" || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const providedHex = signatureHeader.slice("sha256=".length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const expectedHex = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody)
    .digest("hex");

  return crypto.timingSafeEqual(
    Buffer.from(providedHex, "hex"),
    Buffer.from(expectedHex, "hex")
  );
}

/**
 * Verify "Authorization: Bearer <secret>" in constant time.
 */
export function verifyBearer(authHeader, expectedSecret) {
  if (!authHeader || !expectedSecret || typeof authHeader !== "string") return false;
  if (!authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice("Bearer ".length).trim();
  return safeEqual(provided, expectedSecret);
}

/**
 * Read raw bytes from a Web Standard Request with a strict byte cap.
 */
export async function readWebRawBody(request, maxBytes = 512 * 1024) {
  const cl = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(cl) && cl > maxBytes) {
    const err = new Error("Payload too large");
    err.statusCode = 413;
    throw err;
  }
  const ab = await request.arrayBuffer();
  const buf = Buffer.from(ab);
  if (buf.length > maxBytes) {
    const err = new Error("Payload too large");
    err.statusCode = 413;
    throw err;
  }
  return buf;
}

/**
 * Extract normalized inbound DM jobs from a Meta Instagram Messaging webhook payload.
 * Filters out echoes, delivery/read receipts, and unauthorized senders.
 */
export function extractEvents(payload, allowedIgsid = "", discoveryMode = false) {
  if (!payload || payload.object !== "instagram" || !Array.isArray(payload.entry)) {
    return [];
  }

  const allowedSet = new Set(
    String(allowedIgsid || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const jobs = [];
  for (const entry of payload.entry) {
    const events = Array.isArray(entry?.messaging) ? entry.messaging : [];
    for (const ev of events) {
      const msg = ev?.message;
      if (!msg || msg.is_echo === true || msg.is_deleted === true) continue;

      const senderId = String(ev?.sender?.id || "").trim();
      const recipientId = String(ev?.recipient?.id || entry?.id || "").trim();
      const mid = String(msg.mid || "").trim();
      if (!senderId || !mid) continue;

      if (allowedSet.size > 0 && !allowedSet.has(senderId)) {
        continue;
      }
      if (allowedSet.size === 0 && !discoveryMode) {
        continue;
      }

      const attachments = Array.isArray(msg.attachments)
        ? msg.attachments
            .map((a) => ({
              type: String(a?.type || "unknown"),
              url: typeof a?.payload?.url === "string" ? a.payload.url : null,
              title: typeof a?.payload?.title === "string" ? a.payload.title : null,
              reelId: a?.payload?.reel_video_id ? String(a.payload.reel_video_id) : null
            }))
            .filter((a) => a.url || a.title || a.reelId)
        : [];

      const text = typeof msg.text === "string" ? msg.text.trim() : "";
      if (!text && attachments.length === 0) continue;

      jobs.push({
        mid,
        sender_id: senderId,
        recipient_id: recipientId,
        text,
        attachments,
        discovery_only: allowedSet.size === 0 && discoveryMode,
        event_timestamp: Number(ev.timestamp || entry.time || Date.now())
      });
    }
  }
  return jobs;
}
