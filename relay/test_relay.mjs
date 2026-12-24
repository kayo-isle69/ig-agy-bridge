import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  extractEvents,
  safeEqual,
  verifyBearer,
  verifyMetaSignature
} from "./lib/security.js";

test("verifyMetaSignature accepts valid HMAC-SHA256 and rejects tampered/malformed headers", () => {
  const secret = "super-secret-meta-app-key";
  const body = Buffer.from(JSON.stringify({ object: "instagram", entry: [] }), "utf8");
  const sig = "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");

  assert.equal(verifyMetaSignature(body, sig, secret), true);
  assert.equal(verifyMetaSignature(body, sig, "wrong-secret"), false);
  assert.equal(verifyMetaSignature(Buffer.from("tampered"), sig, secret), false);
  assert.equal(verifyMetaSignature(body, "sha256=not-hex", secret), false);
  assert.equal(verifyMetaSignature(body, "", secret), false);
});

test("verifyBearer checks Bearer tokens in constant time", () => {
  assert.equal(verifyBearer("Bearer tok_123", "tok_123"), true);
  assert.equal(verifyBearer("Bearer tok_124", "tok_123"), false);
  assert.equal(verifyBearer("Basic tok_123", "tok_123"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
});

test("extractEvents filters echoes, enforces allowlist, and captures Reel attachments", () => {
  const payload = {
    object: "instagram",
    entry: [
      {
        id: "bot_account_99",
        time: 1735000000,
        messaging: [
          // Bot's own echo -> must be ignored
          {
            sender: { id: "bot_account_99" },
            recipient: { id: "owner_123" },
            message: { mid: "m_echo", is_echo: true, text: "Done." }
          },
          // Unauthorized stranger -> must be dropped
          {
            sender: { id: "stranger_999" },
            recipient: { id: "bot_account_99" },
            message: { mid: "m_stranger", text: "rm -rf /" }
          },
          // Authorized owner sending a Reel attachment
          {
            sender: { id: "owner_123" },
            recipient: { id: "bot_account_99" },
            timestamp: 1735000010,
            message: {
              mid: "m_reel_1",
              text: "verify this skill",
              attachments: [
                {
                  type: "ig_reel",
                  payload: {
                    url: "https://lookaside.fbsbx.com/ig_messaging_cdn/reel.mp4",
                    title: "Cool skill reel",
                    reel_video_id: "123456"
                  }
                }
              ]
            }
          }
        ]
      }
    ]
  };

  const jobs = extractEvents(payload, "owner_123", false);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].mid, "m_reel_1");
  assert.equal(jobs[0].sender_id, "owner_123");
  assert.equal(jobs[0].discovery_only, false);
  assert.equal(jobs[0].attachments.length, 1);
  assert.equal(jobs[0].attachments[0].type, "ig_reel");

  // Fail-closed when allowlist is empty and discoveryMode is false
  assert.equal(extractEvents(payload, "", false).length, 0);

  // Discovery mode marks jobs discovery_only=true
  const disc = extractEvents(payload, "", true);
  assert.equal(disc.length, 2);
  assert.equal(disc[0].discovery_only, true);
});
