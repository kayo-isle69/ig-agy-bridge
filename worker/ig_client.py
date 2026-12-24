"""Minimal Meta Graph API (Instagram API with Facebook Login) & Relay HTTP client (Python 3 stdlib only)."""

from __future__ import annotations

import base64
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_GRAPH_VERSION = "v27.0"
GRAPH_HOST = "https://graph.facebook.com"
MAX_IG_CHARS = 950
MAX_MEDIA_BYTES = 3 * 1024 * 1024  # 3 MiB raw (~4.0 MB base64, safely under Vercel 4.5 MB limit)
ALLOWED_IMAGE_EXTS = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}
FORBIDDEN_PATH_PARTS = {".ssh", ".config", ".gnupg", ".aws", ".env", ".gemini"}
NUMERIC_ID_RE = re.compile(r"^\d+$")
GRAPH_VERSION_RE = re.compile(r"^v\d+\.\d+$")


def _ubuntu_rootfs() -> Path | None:
    prefix = os.environ.get("PREFIX", "/data/data/com.termux/files/usr")
    rootfs = Path(prefix) / "var/lib/proot-distro/containers/ubuntu/rootfs"
    return rootfs if rootfs.is_dir() else None


def resolve_guest_or_host_image(image_path: str) -> Path:
    """Resolve an image path from Ubuntu guest (/root/..., /tmp/...) when running in Termux or Ubuntu."""
    raw = Path(image_path)
    if not raw.is_absolute():
        raise ValueError(f"Image path must be absolute: {image_path}")

    inside_ubuntu = Path("/etc/debian_version").is_file()
    rootfs = None if inside_ubuntu else _ubuntu_rootfs()

    allowed_roots: list[Path] = []
    if inside_ubuntu or rootfs is None:
        allowed_roots = [Path("/root").resolve(), Path("/tmp").resolve()]
        candidate = raw.resolve()
    else:
        guest_root = (rootfs / "root").resolve()
        guest_tmp = (rootfs / "tmp").resolve()
        termux_tmp = Path(os.environ.get("TMPDIR", "/data/data/com.termux/files/usr/tmp")).resolve()
        allowed_roots = [guest_root, guest_tmp, termux_tmp]

        parts = raw.parts
        if len(parts) >= 2 and parts[1] in ("root", "tmp"):
            mapped = (rootfs / Path(*parts[1:])).resolve()
            candidate = mapped if mapped.exists() else raw.resolve()
        else:
            candidate = raw.resolve()

    if not any(candidate == r or r in candidate.parents for r in allowed_roots):
        raise ValueError(f"Image path outside allowed roots: {candidate}")
    if any(part in FORBIDDEN_PATH_PARTS for part in candidate.parts):
        raise ValueError(f"Image path inside restricted directory: {candidate}")
    return candidate


def chunk_message(text: str, limit: int = MAX_IG_CHARS) -> list[str]:
    """Split a long reply into Instagram-safe chunks <= limit chars."""
    cleaned = (text or "").strip()
    if not cleaned:
        return []
    if len(cleaned) <= limit:
        return [cleaned]

    chunks: list[str] = []
    remaining = cleaned
    while remaining:
        if len(remaining) <= limit:
            chunks.append(remaining)
            break
        split_at = remaining.rfind("\n", 0, limit)
        if split_at < limit // 2:
            split_at = remaining.rfind(" ", 0, limit)
        if split_at < limit // 3:
            split_at = limit
        chunks.append(remaining[:split_at].rstrip())
        remaining = remaining[split_at:].lstrip()
    return [c for c in chunks if c]


def _redact_secrets(text: str, headers: dict[str, str] | None = None) -> str:
    out = re.sub(r"([?&]access_token=)[^&\s]+", r"\1[REDACTED]", text)
    auth = (headers or {}).get("Authorization", "")
    if auth.startswith("Bearer "):
        token = auth[len("Bearer "):].strip()
        if token:
            out = out.replace(token, "[REDACTED]")
    return out


def _http_json(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    payload: dict[str, Any] | None = None,
    timeout: int = 20,
) -> tuple[int, Any]:
    req_headers = {"Accept": "application/json", **(headers or {})}
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        req_headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.status
            raw = resp.read()
            if not raw:
                return status, None
            return status, json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        safe_url = _redact_secrets(url, req_headers)
        safe_body = _redact_secrets(body[:280], req_headers)
        raise RuntimeError(f"HTTP {exc.code} on {method} {safe_url}: {safe_body}") from None


class RelayClient:
    def __init__(self, relay_url: str, worker_secret: str) -> None:
        self.relay_url = relay_url.rstrip("/")
        self.headers = {"Authorization": f"Bearer {worker_secret}"}

    def poll_jobs(self) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
        """Claim next pending job and return any stale timed-out jobs."""
        status, body = _http_json(
            f"{self.relay_url}/api/jobs",
            method="GET",
            headers=self.headers,
            timeout=15,
        )
        if status == 204 or not isinstance(body, dict):
            return None, []
        stale = body.get("staleJobs")
        return body.get("job"), (stale if isinstance(stale, list) else [])

    def complete_job(self, job_id: str, status: str, summary: str = "") -> None:
        _http_json(
            f"{self.relay_url}/api/jobs",
            method="POST",
            headers=self.headers,
            payload={
                "jobId": job_id,
                "status": status,
                "resultSummary": summary[:1800],
            },
            timeout=15,
        )

    def upload_local_image(self, image_path: str) -> str:
        resolved = resolve_guest_or_host_image(image_path)
        ext = resolved.suffix.lower()
        content_type = ALLOWED_IMAGE_EXTS.get(ext)
        if not content_type:
            raise ValueError(f"Unsupported image extension: {ext}")
        if not resolved.is_file():
            raise FileNotFoundError(f"Image not found: {resolved}")

        raw = resolved.read_bytes()
        if len(raw) == 0 or len(raw) > MAX_MEDIA_BYTES:
            raise ValueError("Image must be between 1 byte and 3 MiB")

        _, body = _http_json(
            f"{self.relay_url}/api/jobs",
            method="POST",
            headers=self.headers,
            payload={
                "action": "upload_media",
                "contentType": content_type,
                "base64Data": base64.b64encode(raw).decode("ascii"),
            },
            timeout=30,
        )
        url = body.get("url") if isinstance(body, dict) else None
        if not url:
            raise RuntimeError("Relay did not return temporary media URL")
        return str(url)


class InstagramClient:
    """Instagram Messaging client for Facebook Login (graph.facebook.com + System User Token).

    Resolves the linked Facebook Page ID and Page access token via GET /me/accounts
    using the System User token, and uses them for Page-scoped Graph API calls.
    """

    def __init__(
        self,
        access_token: str,
        ig_account_id: str = "",
        graph_version: str = DEFAULT_GRAPH_VERSION,
        graph_host: str = GRAPH_HOST,
    ) -> None:
        token = str(access_token or "").strip()
        if not token:
            raise ValueError("META_SYSTEM_USER_TOKEN must not be empty")
        acct = str(ig_account_id or "").strip()
        if acct and not NUMERIC_ID_RE.match(acct):
            raise ValueError("IG_ACCOUNT_ID must be a numeric Instagram Professional Account ID")
        ver = str(graph_version or DEFAULT_GRAPH_VERSION).strip()
        if not GRAPH_VERSION_RE.match(ver):
            raise ValueError(f"Invalid META_GRAPH_VERSION: {ver!r} (expected e.g. 'v27.0')")

        self.access_token = token
        self.ig_account_id = acct
        self.graph_base = f"{graph_host.rstrip('/')}/{ver}"
        self._page_id: str | None = None
        self._page_access_token: str | None = None

    def _system_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.access_token}"}

    @staticmethod
    def _page_headers(page_access_token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {page_access_token}"}

    def _fetch_accounts(self) -> list[dict[str, Any]]:
        pages: list[dict[str, Any]] = []
        base_fields = "id,name,access_token,instagram_business_account"
        params: list[tuple[str, str]] = [("fields", base_fields)]
        seen_queries: set[str] = set()

        while True:
            qs = urllib.parse.urlencode(params)
            if qs in seen_queries:
                break
            seen_queries.add(qs)

            _, body = _http_json(
                f"{self.graph_base}/me/accounts?{qs}",
                method="GET",
                headers=self._system_headers(),
                timeout=20,
            )
            if not isinstance(body, dict):
                break
            data = body.get("data")
            if isinstance(data, list):
                pages.extend(p for p in data if isinstance(p, dict))

            paging = body.get("paging")
            next_url = paging.get("next") if isinstance(paging, dict) else None
            if not isinstance(next_url, str) or not next_url:
                break

            cursors = paging.get("cursors") if isinstance(paging, dict) else None
            next_cursor = cursors.get("after") if isinstance(cursors, dict) else None
            if isinstance(next_cursor, str) and next_cursor:
                params = [("fields", base_fields), ("after", next_cursor)]
            else:
                # Keep only non-secret pagination params on our own graph_base; never follow remote URLs/tokens.
                parsed_qs = urllib.parse.parse_qsl(urllib.parse.urlsplit(next_url).query)
                next_params = [
                    (k, v)
                    for k, v in parsed_qs
                    if k.lower() != "access_token" and k != "fields"
                ]
                if not next_params:
                    break
                params = [("fields", base_fields), *next_params]
        return pages

    def resolve_page(self, *, force_refresh: bool = False) -> tuple[str, str]:
        """Resolve and cache (page_id, page_access_token) from GET /me/accounts."""
        if not force_refresh and self._page_id and self._page_access_token:
            return self._page_id, self._page_access_token

        pages = self._fetch_accounts()
        if not pages:
            raise RuntimeError(
                "GET /me/accounts returned no Facebook Pages; assign the system user to the Page with pages_show_list"
            )

        selected: dict[str, Any] | None = None
        if self.ig_account_id:
            for page in pages:
                ig_biz = page.get("instagram_business_account")
                ig_id = str(ig_biz.get("id") or "").strip() if isinstance(ig_biz, dict) else ""
                if ig_id == self.ig_account_id:
                    selected = page
                    break
            if selected is None:
                for page in pages:
                    if str(page.get("id") or "").strip() == self.ig_account_id:
                        selected = page
                        break
            if selected is None and len(pages) == 1:
                ig_biz = pages[0].get("instagram_business_account")
                if not (isinstance(ig_biz, dict) and ig_biz.get("id")):
                    selected = pages[0]
        elif len(pages) == 1:
            selected = pages[0]
        else:
            raise RuntimeError(
                f"GET /me/accounts returned {len(pages)} Pages; set IG_ACCOUNT_ID to select the linked Page"
            )

        if selected is None:
            page_ids = [str(p.get("id") or "?") for p in pages]
            raise RuntimeError(
                f"No Page in GET /me/accounts matched IG_ACCOUNT_ID={self.ig_account_id} "
                f"(available page IDs: {', '.join(page_ids)})"
            )

        page_id = str(selected.get("id") or "").strip()
        page_token = str(selected.get("access_token") or "").strip()
        if not NUMERIC_ID_RE.match(page_id):
            raise RuntimeError("GET /me/accounts returned an invalid non-numeric Page ID")
        if not page_token:
            raise RuntimeError(
                f"GET /me/accounts did not return a Page access token for Page {page_id}"
            )

        self._page_id = page_id
        self._page_access_token = page_token
        return page_id, page_token

    @property
    def page_id(self) -> str:
        resolved_id, _ = self.resolve_page()
        return resolved_id

    @property
    def messages_url(self) -> str:
        return f"{self.graph_base}/{self.page_id}/messages"

    def subscribe_webhooks(self, fields: str = "messages") -> dict[str, Any]:
        """Subscribe the linked Facebook Page to app webhooks using its Page access token."""
        page_id, page_token = self.resolve_page()
        qs = urllib.parse.urlencode({"subscribed_fields": fields})
        _, body = _http_json(
            f"{self.graph_base}/{page_id}/subscribed_apps?{qs}",
            method="POST",
            headers=self._page_headers(page_token),
            timeout=20,
        )
        return body if isinstance(body, dict) else {}

    def send_text(self, recipient_id: str, text: str) -> list[dict[str, Any]]:
        chunks = chunk_message(text)
        if not chunks:
            return []
        page_id, page_token = self.resolve_page()
        url = f"{self.graph_base}/{page_id}/messages"
        headers = self._page_headers(page_token)
        results: list[dict[str, Any]] = []
        for part in chunks:
            _, body = _http_json(
                url,
                method="POST",
                headers=headers,
                payload={
                    "recipient": {"id": recipient_id},
                    "message": {"text": part},
                },
                timeout=20,
            )
            results.append(body if isinstance(body, dict) else {})
        return results

    def send_image(self, recipient_id: str, image_url: str) -> dict[str, Any]:
        page_id, page_token = self.resolve_page()
        _, body = _http_json(
            f"{self.graph_base}/{page_id}/messages",
            method="POST",
            headers=self._page_headers(page_token),
            payload={
                "recipient": {"id": recipient_id},
                "message": {
                    "attachment": {
                        "type": "image",
                        "payload": {"url": image_url, "is_reusable": False},
                    }
                },
            },
            timeout=25,
        )
        return body if isinstance(body, dict) else {}
