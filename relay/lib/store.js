import crypto from "node:crypto";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const MAX_MEDIA_BYTES = 3 * 1024 * 1024; // 3 MiB raw (~4.0 MB base64, safely under Vercel 4.5 MB limit)

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return { url, key };
}

async function sbFetch(path, { method = "GET", body, prefer } = {}) {
  const { url, key } = getSupabaseConfig();
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json"
  };
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const err = new Error(`Supabase ${method} ${path} failed (${res.status}): ${errText.slice(0, 200)}`);
    err.statusCode = res.status;
    throw err;
  }

  if (res.status === 204) return null;
  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? res.json() : res.text();
}

export async function enqueueJobs(jobs) {
  if (!jobs.length) return 0;
  const rows = jobs.map((j) => ({
    mid: j.mid,
    sender_id: j.sender_id,
    recipient_id: j.recipient_id,
    text: j.text,
    attachments: j.attachments,
    discovery_only: Boolean(j.discovery_only),
    event_timestamp: j.event_timestamp,
    status: "pending"
  }));

  await sbFetch("ig_jobs?on_conflict=mid", {
    method: "POST",
    body: rows,
    prefer: "resolution=ignore-duplicates,return=minimal"
  });
  return rows.length;
}

/**
 * Mark stale processing jobs (older than staleSeconds) as failed without auto-re-running
 * potentially side-effectful agent commands, and return them so the worker can notify the user.
 */
export async function failStaleJobs(staleSeconds = 600) {
  const cutoffIso = encodeURIComponent(
    new Date(Date.now() - staleSeconds * 1000).toISOString()
  );
  const rows = await sbFetch(
    `ig_jobs?status=eq.processing&claimed_at=lt.${cutoffIso}`,
    {
      method: "PATCH",
      body: {
        status: "failed",
        result_summary: "Worker timed out or restarted before completing this job.",
        completed_at: new Date().toISOString()
      },
      prefer: "return=representation"
    }
  );
  return Array.isArray(rows) ? rows : [];
}

/**
 * Atomically claim the oldest pending job for the local Termux worker.
 */
export async function claimNextJob() {
  const candidates = await sbFetch(
    "ig_jobs?status=eq.pending&order=created_at.asc&limit=3"
  );
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  for (const row of candidates) {
    const claimed = await sbFetch(
      `ig_jobs?id=eq.${encodeURIComponent(row.id)}&status=eq.pending`,
      {
        method: "PATCH",
        body: {
          status: "processing",
          claimed_at: new Date().toISOString()
        },
        prefer: "return=representation"
      }
    );
    if (Array.isArray(claimed) && claimed.length > 0) {
      return claimed[0];
    }
  }
  return null;
}

export async function completeJob(jobId, status, resultSummary = "") {
  const allowed = status === "done" || status === "failed" ? status : "failed";
  await sbFetch(`ig_jobs?id=eq.${encodeURIComponent(jobId)}`, {
    method: "PATCH",
    body: {
      status: allowed,
      result_summary: String(resultSummary || "").slice(0, 2000),
      completed_at: new Date().toISOString()
    },
    prefer: "return=minimal"
  });
}

/**
 * Store a validated temporary PNG/JPEG image (<= 3 MiB) for Instagram Graph API attachment fetch.
 */
export async function storeTempMedia(contentType, base64Data, ttlSeconds = 900) {
  if (contentType !== "image/png" && contentType !== "image/jpeg") {
    throw new Error("Unsupported media type (only image/png and image/jpeg allowed)");
  }
  const raw = Buffer.from(String(base64Data || ""), "base64");
  if (raw.length === 0 || raw.length > MAX_MEDIA_BYTES) {
    throw new Error("Media size must be between 1 byte and 3 MiB");
  }
  if (contentType === "image/png" && !raw.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error("Invalid PNG magic bytes");
  }
  if (contentType === "image/jpeg" && !raw.subarray(0, 3).equals(JPEG_MAGIC)) {
    throw new Error("Invalid JPEG magic bytes");
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  await sbFetch("ig_media", {
    method: "POST",
    body: {
      token,
      content_type: contentType,
      data_base64: raw.toString("base64"),
      expires_at: expiresAt
    },
    prefer: "return=minimal"
  });

  await sbFetch(`ig_media?expires_at=lt.${encodeURIComponent(new Date().toISOString())}`, {
    method: "DELETE",
    prefer: "return=minimal"
  }).catch(() => {});

  return { token, expiresAt };
}

export async function getTempMedia(token) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const nowIso = encodeURIComponent(new Date().toISOString());
  const rows = await sbFetch(
    `ig_media?token=eq.${token}&expires_at=gt.${nowIso}&limit=1`
  );
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows[0];
}
