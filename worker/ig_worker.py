#!/usr/bin/env python3
"""Termux/Ubuntu Instagram DM -> ubuwrk -> video-to-skill -> Antigravity (agy) worker.

Pure Python 3 standard library. Runs safely in Termux (outside proot) or inside Ubuntu.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path
from typing import Any

from ig_client import DEFAULT_GRAPH_VERSION, InstagramClient, RelayClient

URL_RE = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
SEND_IMAGE_RE = re.compile(r"^\s*SEND_IMAGE:\s*(.+?)\s*$", re.MULTILINE)

ALLOWED_VIDEO_HOSTS = {
    "instagram.com",
    "www.instagram.com",
    "m.instagram.com",
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "youtu.be",
    "facebook.com",
    "www.facebook.com",
    "m.facebook.com",
    "fb.watch",
    "lookaside.fbsbx.com",
}

DEFAULT_ENV_PATH = Path.home() / ".config" / "ig-agy-bridge" / ".env"
DEFAULT_STATE_PATH = Path.home() / ".config" / "ig-agy-bridge" / "state.json"
VID2SKILL_SCRIPT = "/root/.gemini/config/skills/video-to-skill/scripts/vid2skill.py"
VID2SKILL_OUT_DIR = "/root/.cache/ig-agy-bridge/reels"
AGY_BIN = "/root/.local/bin/agy"


def load_env_file(path: Path) -> None:
    if not path.is_file():
        return
    try:
        mode = path.stat().st_mode & 0o777
        if mode & 0o077:
            print(
                f"[warn] {path} has permissions {oct(mode)}; recommend chmod 600 {path}",
                file=sys.stderr,
            )
    except OSError:
        pass

    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


SECRET_ENV_KEYS = frozenset(
    {
        "META_SYSTEM_USER_TOKEN",
        "IG_ACCESS_TOKEN",
        "META_APP_SECRET",
        "IG_APP_SECRET",
        "META_VERIFY_TOKEN",
        "IG_VERIFY_TOKEN",
        "BRIDGE_WORKER_SECRET",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_URL",
    }
)


def _subprocess_env() -> dict[str, str]:
    """Strip bridge/Meta/Supabase secrets before spawning ubuwrk, vid2skill, or agy."""
    return {k: v for k, v in os.environ.items() if k not in SECRET_ENV_KEYS}


def find_ubuwrk() -> str:
    repo_script = str(Path(__file__).resolve().parent.parent / "scripts" / "ubuwrk")
    for candidate in (
        shutil.which("ubuwrk"),
        "/data/data/com.termux/files/usr/bin/ubuwrk",
        "/usr/local/bin/ubuwrk",
        repo_script,
        "/root/ig-agy-bridge/scripts/ubuwrk",
    ):
        if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    raise FileNotFoundError("ubuwrk executable not found.")


def is_ubuntu_awake(ubuwrk_bin: str, timeout: int = 30) -> bool:
    """Return True if Ubuntu + the shared Antigravity CLI server are already running."""
    try:
        proc = subprocess.run(
            [ubuwrk_bin, "--status"],
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
            env=_subprocess_env(),
        )
        return proc.returncode == 0
    except Exception:
        return False


def ensure_ubuntu_awake(ubuwrk_bin: str, timeout: int = 90) -> dict[str, Any]:
    """Run `ubuwrk --wake` and wait until Ubuntu + Antigravity CLI respond."""
    proc = subprocess.run(
        [ubuwrk_bin, "--wake"],
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
        env=_subprocess_env(),
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ubuwrk --wake failed ({proc.returncode}): {proc.stderr.strip()}")
    try:
        return json.loads(proc.stdout.strip().splitlines()[-1])
    except Exception:
        return {"awake": True, "raw": proc.stdout.strip()}


def _is_supported_video_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        return False
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower()
    if host in ALLOWED_VIDEO_HOSTS:
        return True
    return host.endswith(".cdninstagram.com") or host.endswith(".fbcdn.net")


def extract_video_url(job: dict[str, Any]) -> str | None:
    """Extract a YouTube/Instagram/Facebook video or Reel URL from DM text or attachments."""
    for att in job.get("attachments") or []:
        url = att.get("url")
        att_type = str(att.get("type", "")).lower()
        if (
            isinstance(url, str)
            and att_type in ("ig_reel", "share", "video", "reel")
            and _is_supported_video_url(url)
        ):
            return url

    text = str(job.get("text") or "")
    for match in URL_RE.findall(text):
        cleaned = match.rstrip(".,)!?;:")
        if _is_supported_video_url(cleaned):
            return cleaned
    return None


def run_vid2skill(ubuwrk_bin: str, video_url: str, slug: str, timeout: int = 240) -> Path:
    """Run local video-to-skill safely via argv (no shell interpolation)."""
    safe_slug = re.sub(r"[^a-z0-9_-]", "-", slug.lower())[:48].strip("-") or "ig-reel"
    proc = subprocess.run(
        [
            ubuwrk_bin,
            "--exec",
            "python3",
            VID2SKILL_SCRIPT,
            video_url,
            "--name",
            safe_slug,
            "--out",
            VID2SKILL_OUT_DIR,
            "--model",
            os.environ.get("WHISPER_MODEL", "base"),
        ],
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
        env=_subprocess_env(),
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"vid2skill failed ({proc.returncode}): {(proc.stderr or proc.stdout).strip()[:300]}"
        )
    return Path(VID2SKILL_OUT_DIR) / safe_slug


def parse_agy_json(stdout: str) -> tuple[str | None, str]:
    """Extract (conversation_id, reply_text) from `agy -p ... --output-format json`."""
    raw = (stdout or "").strip()
    if not raw:
        return None, ""
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            conv_id = (
                data.get("conversationId")
                or data.get("conversation_id")
                or data.get("sessionId")
            )
            text = (
                data.get("result")
                or data.get("text")
                or data.get("response")
                or data.get("output")
                or ""
            )
            if isinstance(text, str) and text.strip():
                return (str(conv_id) if conv_id else None), text.strip()
    except json.JSONDecodeError:
        pass
    return None, raw


def extract_send_images(reply_text: str) -> tuple[str, list[str]]:
    """Pull `SEND_IMAGE: /path/to/file.png` directives out of the agent reply."""
    images = [m.group(1).strip() for m in SEND_IMAGE_RE.finditer(reply_text)]
    cleaned = SEND_IMAGE_RE.sub("", reply_text).strip()
    return cleaned, images


def load_state(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {"threads": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("threads"), dict):
            return data
    except Exception:
        pass
    return {"threads": {}}


def save_state(path: Path, state: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(state, indent=2))
    tmp.replace(path)


def build_prompt(job: dict[str, Any], skill_dir: Path | None, is_followup: bool) -> str:
    text = str(job.get("text") or "").strip()
    if skill_dir is not None:
        return (
            "The user sent you a video/Reel via Instagram DM (continuing the same Instagram session) and it has been locally extracted with video-to-skill.\n"
            f"Extracted folder: {skill_dir}\n"
            f"User message: {text or '(Reel attached without caption)'}\n\n"
            "Instructions:\n"
            f"1. Read {skill_dir}/transcript.md first and inspect only the key frames in {skill_dir}/frames/ that show URLs, repos, commands, or visuals.\n"
            "2. Identify every tool, repo, or skill mentioned and verify its safety, license, and authenticity.\n"
            "3. DO NOT install anything yet — reply concisely for Instagram DM (plain text, under 850 chars) with what you learned, your verification verdict, and ask: 'Want me to install it? Reply YES or NO.'\n"
            "4. If you want to attach a screenshot/image to your DM reply, put a final line: SEND_IMAGE: /absolute/path/to/image.png"
        )
    if is_followup:
        return (
            f"Instagram DM from the user (same persistent session): {text}\n\n"
            "Respond concisely in plain text (under 850 chars) for Instagram DM. "
            "If the user confirmed YES to install what you just verified, install it cleanly, verify it works, and end with 'Done.'. "
            "Before installing any new global software/skill, verify it first and ask for YES/NO confirmation. "
            "To attach a screenshot or generated image, end with: SEND_IMAGE: /absolute/path/to/image.png"
        )
    return (
        f"Instagram DM request from the user: {text}\n\n"
        "Respond concisely in plain text (under 850 chars) for Instagram DM. "
        "Before installing any new global software/skill, verify it first and ask for YES/NO confirmation. "
        "To attach a screenshot or generated image, end with: SEND_IMAGE: /absolute/path/to/image.png"
    )


def _run_agy_cmd(
    ubuwrk_bin: str,
    prompt: str,
    conversation_id: str | None,
    timeout: int,
) -> subprocess.CompletedProcess[str]:
    # Never pass `--server` with `-p`: `agy` rejects `--server` outside interactive local sessions.
    cmd = [ubuwrk_bin, "--exec", AGY_BIN, "-p", prompt, "--output-format", "json", "--mode", "auto"]
    if conversation_id:
        cmd.extend(["-r", conversation_id])
    model = os.environ.get("AGY_MODEL", "").strip()
    if model:
        cmd.extend(["--model", model])
    return subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
        env=_subprocess_env(),
    )


def _is_missing_conversation_error(proc: subprocess.CompletedProcess[str]) -> bool:
    """True only when `agy -r <id>` failed before running any turn because the conversation does not exist."""
    if (proc.stdout or "").strip():
        return False
    err_lower = (proc.stderr or "").lower()
    return any(
        phrase in err_lower
        for phrase in (
            "conversation not found",
            "no such conversation",
            "unknown conversation",
        )
    )


def call_agy(
    ubuwrk_bin: str,
    prompt: str,
    conversation_id: str | None = None,
    timeout: int = 420,
) -> tuple[str | None, str]:
    proc = _run_agy_cmd(ubuwrk_bin, prompt, conversation_id, timeout)
    if proc.returncode != 0 and conversation_id and _is_missing_conversation_error(proc):
        proc = _run_agy_cmd(ubuwrk_bin, prompt, None, timeout)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(f"agy failed ({proc.returncode}): {err[:300]}")
    return parse_agy_json(proc.stdout)


def notify_stale_jobs(
    stale_jobs: list[dict[str, Any]],
    ig: InstagramClient,
    allowed_igsids: set[str],
) -> None:
    """Inform the owner when an earlier processing job timed out (never auto-re-run)."""
    for sj in stale_jobs:
        sid = str(sj.get("sender_id") or "").strip()
        if sid and sid in allowed_igsids:
            try:
                ig.send_text(
                    sid,
                    "Your earlier request timed out after a background interruption and was marked failed (not auto-rerun for safety). Resend it if you still want me to run it.",
                )
            except Exception as exc:
                print(f"[ig-worker] Could not notify stale job {sj.get('id')}: {exc}", file=sys.stderr)


def process_job(
    job: dict[str, Any],
    relay: RelayClient,
    ig: InstagramClient,
    ubuwrk_bin: str,
    state_path: Path,
    allowed_igsids: set[str],
) -> None:
    job_id = str(job["id"])
    sender_id = str(job.get("sender_id") or "").strip()
    text = str(job.get("text") or "").strip()

    if job.get("discovery_only") or not allowed_igsids:
        ig.send_text(
            sender_id,
            f"Discovery mode active. Your Instagram IGSID is: {sender_id}\n"
            "Add this value to ALLOWED_IGSID in Vercel and ~/.config/ig-agy-bridge/.env, "
            "set DISCOVERY_MODE=false, and redeploy Vercel to enable agent execution.",
        )
        relay.complete_job(job_id, "done", f"Discovery IGSID returned: {sender_id}")
        return

    if sender_id not in allowed_igsids:
        relay.complete_job(job_id, "failed", f"Blocked unauthorized sender {sender_id}")
        return

    state = load_state(state_path)
    threads = state["threads"]

    if text.lower() in ("/new", "/reset", "new chat"):
        threads.pop(sender_id, None)
        save_state(state_path, state)
        ig.send_text(sender_id, "Started a fresh conversation thread. Send a Reel or request anytime.")
        relay.complete_job(job_id, "done", "Thread reset")
        return

    # 1. Check if Ubuntu + agy server are already running; only wake when asleep
    already_awake = is_ubuntu_awake(ubuwrk_bin)
    if not already_awake:
        ensure_ubuntu_awake(ubuwrk_bin)

    video_url = extract_video_url(job)
    skill_dir: Path | None = None

    if video_url:
        ack = (
            "Extracting your Reel locally with video-to-skill..."
            if already_awake
            else "Woke Ubuntu/agy. Extracting your Reel locally with video-to-skill..."
        )
        ig.send_text(sender_id, ack)
        slug = f"reel-{int(time.time())}"
        skill_dir = run_vid2skill(ubuwrk_bin, video_url, slug)
    elif not already_awake:
        ig.send_text(sender_id, "Woke Ubuntu/agy — working on your request...")

    # Keep one persistent Antigravity session across all Reels, installs, and normal messages
    prev_conv_id = threads.get(sender_id)
    prompt = build_prompt(job, skill_dir, is_followup=bool(prev_conv_id and not video_url))
    conv_id, raw_reply = call_agy(
        ubuwrk_bin,
        prompt,
        conversation_id=prev_conv_id,
    )

    if conv_id and conv_id != prev_conv_id:
        threads[sender_id] = conv_id
        save_state(state_path, state)

    reply_text, image_paths = extract_send_images(raw_reply)
    if reply_text:
        ig.send_text(sender_id, reply_text)

    for img_path in image_paths[:3]:
        try:
            public_url = relay.upload_local_image(img_path)
            ig.send_image(sender_id, public_url)
        except Exception as exc:
            ig.send_text(sender_id, f"(Could not attach image {Path(img_path).name}: {exc})")

    summary = reply_text or ("Sent image(s)" if image_paths else "Completed")
    relay.complete_job(job_id, "done", summary[:500])


def main() -> int:
    env_path = Path(os.environ.get("IG_BRIDGE_ENV", str(DEFAULT_ENV_PATH)))
    load_env_file(env_path)

    relay_url = os.environ.get("RELAY_URL", "").strip()
    worker_secret = os.environ.get("BRIDGE_WORKER_SECRET", "").strip()
    system_token = (
        os.environ.get("META_SYSTEM_USER_TOKEN", "").strip()
        or os.environ.get("IG_ACCESS_TOKEN", "").strip()
    )
    ig_account_id = os.environ.get("IG_ACCOUNT_ID", "").strip()
    graph_version = os.environ.get("META_GRAPH_VERSION", DEFAULT_GRAPH_VERSION).strip() or DEFAULT_GRAPH_VERSION
    allowed_raw = os.environ.get("ALLOWED_IGSID", "").strip()
    poll_interval = max(2, int(os.environ.get("POLL_INTERVAL_SECONDS", "5")))
    state_path = Path(os.environ.get("IG_BRIDGE_STATE", str(DEFAULT_STATE_PATH)))

    if "--subscribe" in sys.argv[1:]:
        if not system_token or not ig_account_id:
            print("[error] --subscribe requires META_SYSTEM_USER_TOKEN and IG_ACCOUNT_ID", file=sys.stderr)
            return 2
        ig = InstagramClient(system_token, ig_account_id, graph_version=graph_version)
        res = ig.subscribe_webhooks("messages")
        print(f"[ig-worker] Subscribed page {ig.page_id} (ig={ig_account_id}) on {ig.graph_base}: {json.dumps(res)}")
        return 0

    missing = [
        name
        for name, val in (
            ("RELAY_URL", relay_url),
            ("BRIDGE_WORKER_SECRET", worker_secret),
            ("META_SYSTEM_USER_TOKEN", system_token),
            ("IG_ACCOUNT_ID", ig_account_id),
        )
        if not val
    ]
    if missing:
        print(f"[error] Missing required env vars: {', '.join(missing)}", file=sys.stderr)
        print(f"Create {env_path} from .env.example first.", file=sys.stderr)
        return 2

    allowed_igsids = {s.strip() for s in allowed_raw.split(",") if s.strip()}
    ubuwrk_bin = find_ubuwrk()
    relay = RelayClient(relay_url, worker_secret)
    ig = InstagramClient(system_token, ig_account_id, graph_version=graph_version)

    print(
        f"[ig-worker] Polling {relay_url}/api/jobs every {poll_interval}s "
        f"(graph={ig.graph_base}, ig={ig_account_id}, ubuwrk={ubuwrk_bin}, allowlist={len(allowed_igsids)} sender(s))",
        flush=True,
    )

    backoff = poll_interval
    while True:
        try:
            job, stale_jobs = relay.poll_jobs()
            backoff = poll_interval
            if stale_jobs:
                notify_stale_jobs(stale_jobs, ig, allowed_igsids)
            if job:
                print(f"[ig-worker] Claimed job {job.get('id')} from {job.get('sender_id')}", flush=True)
                try:
                    process_job(job, relay, ig, ubuwrk_bin, state_path, allowed_igsids)
                except Exception as exc:
                    print(f"[ig-worker] Job {job.get('id')} failed: {exc}", file=sys.stderr, flush=True)
                    try:
                        relay.complete_job(str(job["id"]), "failed", str(exc))
                        if str(job.get("sender_id") or "") in allowed_igsids:
                            ig.send_text(str(job["sender_id"]), f"Error handling your request: {str(exc)[:300]}")
                    except Exception:
                        pass
            else:
                time.sleep(poll_interval)
        except KeyboardInterrupt:
            print("\n[ig-worker] Stopped.", flush=True)
            return 0
        except Exception as exc:
            print(f"[ig-worker] Poll error: {exc} (retrying in {backoff}s)", file=sys.stderr, flush=True)
            time.sleep(backoff)
            backoff = min(30, backoff * 2)


if __name__ == "__main__":
    raise SystemExit(main())
