import {
  extractEvents,
  readWebRawBody,
  safeEqual,
  verifyMetaSignature
} from "../lib/security.js";
import { enqueueJobs } from "../lib/store.js";

function getVerifyToken() {
  return process.env.META_VERIFY_TOKEN || process.env.IG_VERIFY_TOKEN || "";
}

function getAppSecret() {
  return process.env.META_APP_SECRET || process.env.IG_APP_SECRET || "";
}

export async function GET(request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge") || "";

  const expectedToken = getVerifyToken();
  if (mode === "subscribe" && expectedToken && safeEqual(token, expectedToken)) {
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request) {
  const appSecret = getAppSecret();
  if (!appSecret) {
    return new Response("Webhook not configured", { status: 500 });
  }

  let rawBody;
  try {
    rawBody = await readWebRawBody(request, 512 * 1024);
  } catch (err) {
    return new Response(err.message, { status: err.statusCode || 400 });
  }

  const signature = request.headers.get("x-hub-signature-256") || "";
  if (!verifyMetaSignature(rawBody, signature, appSecret)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const discoveryMode = process.env.DISCOVERY_MODE === "true";
  const jobs = extractEvents(payload, process.env.ALLOWED_IGSID || "", discoveryMode);

  try {
    if (jobs.length > 0) {
      await enqueueJobs(jobs);
    }
  } catch (err) {
    console.error("Failed to enqueue IG job:", err.message);
    return new Response("Queue error", { status: 500 });
  }

  return new Response("EVENT_RECEIVED", {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}
