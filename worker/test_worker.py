"""Unit tests for the Instagram -> ubuwrk -> video-to-skill -> Antigravity worker."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import ig_client  # noqa: E402
import ig_worker  # noqa: E402


class WorkerUnitTests(unittest.TestCase):
    def test_chunk_message_respects_limit(self) -> None:
        long_text = ("This is a verified summary line.\n" * 60).strip()
        chunks = ig_client.chunk_message(long_text, limit=200)
        self.assertGreater(len(chunks), 3)
        for c in chunks:
            self.assertLessEqual(len(c), 200)
        self.assertIn("verified summary", " ".join(chunks))

    def test_extract_video_url_from_attachment_and_text(self) -> None:
        job_att = {
            "text": "check this",
            "attachments": [
                {"type": "ig_reel", "url": "https://lookaside.fbsbx.com/ig_messaging_cdn/abc.mp4"}
            ],
        }
        self.assertEqual(
            ig_worker.extract_video_url(job_att),
            "https://lookaside.fbsbx.com/ig_messaging_cdn/abc.mp4",
        )

        job_text = {
            "text": "hey analyze https://www.instagram.com/reel/DfEes-hh0ot/ please!",
            "attachments": [],
        }
        self.assertEqual(
            ig_worker.extract_video_url(job_text),
            "https://www.instagram.com/reel/DfEes-hh0ot/",
        )

        job_plain = {"text": "YES install it", "attachments": []}
        self.assertIsNone(ig_worker.extract_video_url(job_plain))

        # Non-video attachment on lookaside.fbsbx.com must NOT be routed to vid2skill
        job_img = {
            "text": "",
            "attachments": [
                {"type": "image", "url": "https://lookaside.fbsbx.com/ig_messaging_cdn/photo.jpg"}
            ],
        }
        self.assertIsNone(ig_worker.extract_video_url(job_img))

        # Spoofed query string on unrelated host must NOT match
        job_spoof = {"text": "https://evil.example/?x=instagram.com/reel/abc", "attachments": []}
        self.assertIsNone(ig_worker.extract_video_url(job_spoof))

    def test_extract_send_images(self) -> None:
        raw = "Verified and installed.\nDone.\nSEND_IMAGE: /tmp/result.png\n"
        text, imgs = ig_worker.extract_send_images(raw)
        self.assertEqual(text, "Verified and installed.\nDone.")
        self.assertEqual(imgs, ["/tmp/result.png"])

    def test_upload_local_image_blocks_traversal_and_secrets(self) -> None:
        client = ig_client.RelayClient("https://example.com", "secret")
        with self.assertRaises(ValueError):
            client.upload_local_image("/etc/passwd")
        with self.assertRaises(ValueError):
            client.upload_local_image("/root/.ssh/id_ed25519.png")

    def test_new_reel_reuses_single_persistent_session(self) -> None:
        relay = mock.Mock()
        ig = mock.Mock()
        with tempfile.TemporaryDirectory() as td:
            state_path = Path(td) / "state.json"
            ig_worker.save_state(state_path, {"threads": {"owner_123": "persistent-conv"}})
            job = {
                "id": "job-3",
                "sender_id": "owner_123",
                "text": "https://youtu.be/dQw4w9WgXcQ",
                "attachments": [],
                "discovery_only": False,
            }
            with mock.patch.object(ig_worker, "is_ubuntu_awake", return_value=True), mock.patch.object(
                ig_worker, "ensure_ubuntu_awake"
            ) as m_wake, mock.patch.object(
                ig_worker, "run_vid2skill", return_value=Path("/root/.cache/ig-agy-bridge/reels/r")
            ), mock.patch.object(
                ig_worker, "call_agy", return_value=("persistent-conv", "Summary in same session")
            ) as m_agy:
                ig_worker.process_job(job, relay, ig, "/usr/local/bin/ubuwrk", state_path, {"owner_123"})
                m_wake.assert_not_called()
                m_agy.assert_called_once_with(
                    "/usr/local/bin/ubuwrk",
                    mock.ANY,
                    conversation_id="persistent-conv",
                )
                saved = ig_worker.load_state(state_path)
                self.assertEqual(saved["threads"]["owner_123"], "persistent-conv")
                # No "Awake via ubuwrk" spam when already awake
                self.assertNotIn("Awake via ubuwrk", ig.send_text.call_args_list[0][0][1])

    def test_normal_dm_when_awake_sends_direct_reply_in_same_session(self) -> None:
        relay = mock.Mock()
        ig = mock.Mock()
        with tempfile.TemporaryDirectory() as td:
            state_path = Path(td) / "state.json"
            ig_worker.save_state(state_path, {"threads": {"owner_123": "persistent-conv"}})
            job = {
                "id": "job-4",
                "sender_id": "owner_123",
                "text": "YES install it",
                "attachments": [],
                "discovery_only": False,
            }
            with mock.patch.object(ig_worker, "is_ubuntu_awake", return_value=True), mock.patch.object(
                ig_worker, "ensure_ubuntu_awake"
            ) as m_wake, mock.patch.object(
                ig_worker, "call_agy", return_value=("persistent-conv", "Installed. Done.")
            ) as m_agy:
                ig_worker.process_job(job, relay, ig, "/usr/local/bin/ubuwrk", state_path, {"owner_123"})
                m_wake.assert_not_called()
                m_agy.assert_called_once_with(
                    "/usr/local/bin/ubuwrk",
                    mock.ANY,
                    conversation_id="persistent-conv",
                )
                # Only the actual reply is sent (no "Woke Ubuntu" / "Awake via ubuwrk" filler)
                ig.send_text.assert_called_once_with("owner_123", "Installed. Done.")

    def test_run_agy_cmd_never_passes_interactive_server_flag_or_bridge_secrets(self) -> None:
        fake_proc = mock.Mock(returncode=0, stdout='{"conversationId":"c1","result":"ok"}', stderr="")
        with mock.patch.dict(
            os.environ,
            {
                "META_SYSTEM_USER_TOKEN": "super-secret-meta-tok",
                "BRIDGE_WORKER_SECRET": "super-secret-worker-tok",
            },
        ), mock.patch.object(ig_worker.subprocess, "run", return_value=fake_proc) as m_sub:
            ig_worker._run_agy_cmd("/usr/local/bin/ubuwrk", "hello", "conv-1", 60)
            argv = m_sub.call_args.args[0]
            child_env = m_sub.call_args.kwargs["env"]
            self.assertNotIn("--server", argv)
            self.assertIn("-p", argv)
            self.assertIn("-r", argv)
            self.assertNotIn("META_SYSTEM_USER_TOKEN", child_env)
            self.assertNotIn("BRIDGE_WORKER_SECRET", child_env)

    def test_call_agy_retries_missing_conversation_and_never_resubmits_mid_turn_errors(self) -> None:
        def make_proc(rc: int, stdout: str = "", stderr: str = "") -> mock.Mock:
            p = mock.Mock()
            p.returncode = rc
            p.stdout = stdout
            p.stderr = stderr
            return p

        # 1. Unknown conversation -> retries once without conversation_id
        with mock.patch.object(
            ig_worker,
            "_run_agy_cmd",
            side_effect=[
                make_proc(1, "", "unknown conversation id"),
                make_proc(0, '{"conversationId":"fresh-1","result":"Hello"}', ""),
            ],
        ) as m_run:
            conv_id, reply = ig_worker.call_agy("/usr/local/bin/ubuwrk", "hi", "stale-id")
            self.assertEqual((conv_id, reply), ("fresh-1", "Hello"))
            self.assertEqual(
                [c.args[2] for c in m_run.call_args_list],
                ["stale-id", None],
            )

        # 2. Mid-turn network/API error with stdout output must NEVER resubmit the prompt
        with mock.patch.object(
            ig_worker,
            "_run_agy_cmd",
            return_value=make_proc(
                1,
                '{"status":"ERROR","result":"DONE"}',
                "There was a network issue connecting to the server, please try again.",
            ),
        ) as m_run:
            with self.assertRaises(RuntimeError):
                ig_worker.call_agy("/usr/local/bin/ubuwrk", "install foo", "conv-1")
            self.assertEqual(m_run.call_count, 1)

    def test_facebook_login_client_resolves_page_token_for_subscribe_and_messages(self) -> None:
        client = ig_client.InstagramClient("sys-secret-tok", "17841405555555555", graph_version="v27.0")
        with self.assertRaises(ValueError):
            ig_client.InstagramClient("", "17841405555555555")
        with self.assertRaises(ValueError):
            ig_client.InstagramClient("sys-tok", "me/evil")
        with self.assertRaises(ValueError):
            ig_client.InstagramClient("sys-tok", "17841405555555555", graph_version="bad")

        accounts_payload = {
            "data": [
                {
                    "id": "111111111111",
                    "name": "Other Page",
                    "access_token": "other-page-tok",
                    "instagram_business_account": {"id": "17841409999999999"},
                },
                {
                    "id": "222222222222",
                    "name": "Bot Page",
                    "access_token": "page-secret-tok",
                    "instagram_business_account": {"id": "17841405555555555"},
                },
            ]
        }

        with mock.patch.object(
            ig_client,
            "_http_json",
            side_effect=[
                (200, accounts_payload),
                (200, {"success": True}),
                (200, {"message_id": "m_1"}),
                (200, {"message_id": "m_2"}),
            ],
        ) as m_http:
            res = client.subscribe_webhooks("messages")
            self.assertEqual(res, {"success": True})
            self.assertEqual(client.page_id, "222222222222")
            self.assertEqual(
                client.messages_url,
                "https://graph.facebook.com/v27.0/222222222222/messages",
            )
            client.send_text("recipient_1", "Done.")
            client.send_image("recipient_1", "https://example.com/a.png")

            # GET /me/accounts is cached and called only once across subscribe + sends
            self.assertEqual(m_http.call_count, 4)
            self.assertEqual(
                m_http.call_args_list[0],
                mock.call(
                    "https://graph.facebook.com/v27.0/me/accounts?fields=id%2Cname%2Caccess_token%2Cinstagram_business_account",
                    method="GET",
                    headers={"Authorization": "Bearer sys-secret-tok"},
                    timeout=20,
                ),
            )
            self.assertEqual(
                m_http.call_args_list[1],
                mock.call(
                    "https://graph.facebook.com/v27.0/222222222222/subscribed_apps?subscribed_fields=messages",
                    method="POST",
                    headers={"Authorization": "Bearer page-secret-tok"},
                    timeout=20,
                ),
            )
            self.assertEqual(
                m_http.call_args_list[2],
                mock.call(
                    "https://graph.facebook.com/v27.0/222222222222/messages",
                    method="POST",
                    headers={"Authorization": "Bearer page-secret-tok"},
                    payload={"recipient": {"id": "recipient_1"}, "message": {"text": "Done."}},
                    timeout=20,
                ),
            )
            self.assertEqual(
                m_http.call_args_list[3],
                mock.call(
                    "https://graph.facebook.com/v27.0/222222222222/messages",
                    method="POST",
                    headers={"Authorization": "Bearer page-secret-tok"},
                    payload={
                        "recipient": {"id": "recipient_1"},
                        "message": {
                            "attachment": {
                                "type": "image",
                                "payload": {"url": "https://example.com/a.png", "is_reusable": False},
                            }
                        },
                    },
                    timeout=25,
                ),
            )

    def test_resolve_page_errors_and_http_redaction_never_leak_tokens(self) -> None:
        client = ig_client.InstagramClient("sys-secret-tok", "17841405555555555")
        mismatch_payload = {
            "data": [
                {
                    "id": "111111111111",
                    "name": "Wrong Page",
                    "access_token": "leaked-page-tok",
                    "instagram_business_account": {"id": "17841409999999999"},
                }
            ]
        }
        with mock.patch.object(ig_client, "_http_json", return_value=(200, mismatch_payload)):
            with self.assertRaises(RuntimeError) as ctx:
                client.resolve_page()
            err = str(ctx.exception)
            self.assertIn("111111111111", err)
            self.assertNotIn("leaked-page-tok", err)
            self.assertNotIn("sys-secret-tok", err)

        # Verify _redact_secrets scrubs both query access_token and Bearer tokens
        redacted = ig_client._redact_secrets(
            "https://graph.facebook.com/v27.0/me?access_token=tok123&x=1 body=tok456",
            {"Authorization": "Bearer tok456"},
        )
        self.assertNotIn("tok123", redacted)
        self.assertNotIn("tok456", redacted)
        self.assertIn("[REDACTED]", redacted)

    def test_fetch_accounts_pagination_supports_cursors_and_offset_without_leaking_tokens(self) -> None:
        client = ig_client.InstagramClient("sys-secret-tok", "17841405555555555", graph_version="v27.0")
        page1 = {
            "data": [{"id": "100", "access_token": "tok-100", "instagram_business_account": {"id": "1"}}],
            "paging": {
                "cursors": {"after": "CUR1"},
                "next": "https://graph.facebook.com/v27.0/me/accounts?access_token=SHOULD_STRIP&after=CUR1",
            },
        }
        page2 = {
            "data": [{"id": "200", "access_token": "tok-200", "instagram_business_account": {"id": "2"}}],
            "paging": {
                "next": "https://evil.example/me/accounts?access_token=SHOULD_STRIP&offset=2&__after_id=enc_2",
            },
        }
        page3 = {
            "data": [
                {
                    "id": "300",
                    "access_token": "tok-300",
                    "instagram_business_account": {"id": "17841405555555555"},
                }
            ]
        }
        with mock.patch.object(
            ig_client, "_http_json", side_effect=[(200, page1), (200, page2), (200, page3)]
        ) as m_http:
            page_id, page_tok = client.resolve_page()
            self.assertEqual((page_id, page_tok), ("300", "tok-300"))
            self.assertEqual(m_http.call_count, 3)
            for call in m_http.call_args_list:
                url = call.args[0]
                self.assertTrue(url.startswith("https://graph.facebook.com/v27.0/me/accounts?"))
                self.assertNotIn("SHOULD_STRIP", url)
                self.assertNotIn("access_token=", url)
            self.assertIn("after=CUR1", m_http.call_args_list[1].args[0])
            self.assertIn("offset=2", m_http.call_args_list[2].args[0])
            self.assertIn("__after_id=enc_2", m_http.call_args_list[2].args[0])

    def test_discovery_mode_never_executes_agy(self) -> None:
        relay = mock.Mock()
        ig = mock.Mock()
        with tempfile.TemporaryDirectory() as td:
            state_path = Path(td) / "state.json"
            job = {
                "id": "job-1",
                "sender_id": "178414000001",
                "text": "hi",
                "attachments": [],
                "discovery_only": True,
            }
            with mock.patch.object(ig_worker, "call_agy") as m_agy, mock.patch.object(
                ig_worker, "ensure_ubuntu_awake"
            ) as m_wake:
                ig_worker.process_job(job, relay, ig, "/usr/local/bin/ubuwrk", state_path, set())
                m_agy.assert_not_called()
                m_wake.assert_not_called()
                ig.send_text.assert_called_once()
                self.assertIn("178414000001", ig.send_text.call_args[0][1])
                relay.complete_job.assert_called_once_with("job-1", "done", mock.ANY)

    def test_reel_flow_wakes_ubuntu_runs_vid2skill_and_replies(self) -> None:
        relay = mock.Mock()
        relay.upload_local_image.return_value = "https://your-relay.vercel.app/api/media?id=abc"
        ig = mock.Mock()

        with tempfile.TemporaryDirectory() as td:
            state_path = Path(td) / "state.json"
            job = {
                "id": "job-2",
                "sender_id": "owner_123",
                "text": "https://www.instagram.com/reel/DfEes-hh0ot/",
                "attachments": [],
                "discovery_only": False,
            }
            with mock.patch.object(ig_worker, "is_ubuntu_awake", return_value=False), mock.patch.object(
                ig_worker, "ensure_ubuntu_awake", return_value={"awake": True, "server": "running"}
            ) as m_wake, mock.patch.object(
                ig_worker, "run_vid2skill", return_value=Path("/root/.cache/ig-agy-bridge/reels/reel-1")
            ) as m_v2s, mock.patch.object(
                ig_worker,
                "call_agy",
                return_value=("conv-999", "Verified safe MIT skill.\nWant me to install it? Reply YES or NO.\nSEND_IMAGE: /tmp/preview.png"),
            ) as m_agy:
                ig_worker.process_job(job, relay, ig, "/usr/local/bin/ubuwrk", state_path, {"owner_123"})

                m_wake.assert_called_once_with("/usr/local/bin/ubuwrk")
                m_v2s.assert_called_once()
                m_agy.assert_called_once_with(
                    "/usr/local/bin/ubuwrk",
                    mock.ANY,
                    conversation_id=None,
                )
                self.assertEqual(ig.send_text.call_count, 2)  # wake ack + reply
                ig.send_image.assert_called_once_with(
                    "owner_123", "https://your-relay.vercel.app/api/media?id=abc"
                )
                saved = ig_worker.load_state(state_path)
                self.assertEqual(saved["threads"]["owner_123"], "conv-999")


if __name__ == "__main__":
    unittest.main()
