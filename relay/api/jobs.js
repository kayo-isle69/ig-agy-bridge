import { readWebRawBody, verifyBearer } from "../lib/security.js";
import {
  claimNextJob,
  completeJob,
  failStaleJobs,
  storeTempMedia
} from "../lib/store.js";

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function getBaseUrl(request) {
  const envUrl = (process.env.PUBLIC_RELAY_URL || "").replace(/\/+$/, "");
  if (envUrl) return envUrl;
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").trim();
  if (!/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) {
    throw new Error("Invalid Host header");
  }
  return `https://${host}`;
}

export async function GET(request) {
  const secret = process.env.BRIDGE_WORKER_SECRET || "";
  if (!secret || !verifyBearer(request.headers.get("authorization"), secret)) {
    return jsonResp({ error: "Unauthorized" }, 401);
  }

  try {
    const staleJobs = await failStaleJobs(600);
    const job = await claimNextJob();
    if (!job && staleJobs.length === 0) {
      return new Response(null, { status: 204 });
    }
    return jsonResp({ job: job || null, staleJobs });
  } catch (err) {
    console.error("claimNextJob error:", err.message);
    return jsonResp({ error: "Queue fetch failed" }, 500);
  }
}

export async function POST(request) {
  const secret = process.env.BRIDGE_WORKER_SECRET || "";
  if (!secret || !verifyBearer(request.headers.get("authorization"), secret)) {
    return jsonResp({ error: "Unauthorized" }, 401);
  }

  let body;
  try {
    const raw = await readWebRawBody(request, 4400 * 1024);
    body = JSON.parse(raw.toString("utf8"));
  } catch (err) {
    return jsonResp({ error: err.message || "Invalid JSON body" }, err.statusCode || 400);
  }

  try {
    if (body.action === "upload_media") {
      const { token, expiresAt } = await storeTempMedia(
        body.contentType,
        body.base64Data
      );
      const base = getBaseUrl(request);
      return jsonResp({
        url: `${base}/api/media?id=${token}`,
        expiresAt
      });
    }

    if (!body.jobId) {
      return jsonResp({ error: "Missing jobId" }, 400);
    }

    await completeJob(body.jobId, body.status, body.resultSummary);
    return jsonResp({ ok: true });
  } catch (err) {
    console.error("POST /api/jobs error:", err.message);
    return jsonResp({ error: err.message }, 400);
  }
}
