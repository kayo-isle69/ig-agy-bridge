# ig-agy-bridge

Open-source bridge connecting **Instagram DMs** (`graph.facebook.com`, Meta Graph API `v27.0`) to a local **Android Termux + Ubuntu (`proot-distro`)** workspace running **`video-to-skill`** and **Antigravity CLI (`agy`)**.

Send an Instagram Reel, YouTube/Facebook video link, or plain text request from your phone. A stateless Vercel relay verifies the webhook and queues the job in Supabase; your local Termux worker wakes Ubuntu via `ubuwrk`, extracts videos locally at $0 API cost, verifies skills or repos before touching disk, asks for your explicit `YES` / `NO`, and replies directly in the same Instagram DM thread (with optional screenshot attachments).

## Architecture

```text
Your Instagram DM (Reel / video URL / text / "YES" / "/new")
        │
        ▼  (HTTPS POST + X-Hub-Signature-256 verified against raw body)
Vercel Relay  https://<your-relay-domain>/api/webhook
        │     drops echoes & unauthorized senders, queues job in Supabase
        ▼  (Bearer-authenticated poll over HTTPS — no open ports on phone)
Termux Wake Worker (worker/ig_worker.py — Python 3 stdlib only, 0 pip deps)
        │  1. Checks `ubuwrk --status` (runs `ubuwrk --wake` only when asleep)
        │  2. If Reel/video URL → runs `video-to-skill` locally ($0 API)
        │  3. Calls `agy -p ... --output-format json --mode auto [-r <convId>]`
        │  4. Uploads any `SEND_IMAGE:` screenshot to `/api/media` (15-min TTL)
        ▼
POST https://graph.facebook.com/v27.0/{PAGE_ID}/messages
     Page token resolved & cached from never-expiring META_SYSTEM_USER_TOKEN
```

## Repository Structure

| Path | Purpose |
| :--- | :--- |
| `relay/api/webhook.js` | Meta webhook verification (`GET`) and raw-body HMAC-SHA256 ingestion (`POST`) |
| `relay/api/jobs.js` | Bearer-authenticated job polling, completion, stale-job cleanup, and temp media upload |
| `relay/api/media.js` | Serves 64-hex tokenized PNG/JPEG screenshots (15-min TTL, `nosniff`) |
| `relay/api/health.js` | Non-secret configuration readiness check |
| `relay/lib/security.js` | Constant-time signature/Bearer verification and event allowlist extraction |
| `relay/lib/store.js` | Supabase REST client for `ig_jobs` and `ig_media` (PNG/JPEG magic-byte validation) |
| `supabase/schema.sql` | PostgreSQL schema with RLS enabled and zero public policies |
| `worker/ig_worker.py` | Zero-dependency Python 3 polling worker, persistent thread store, `video-to-skill` & `agy` runner |
| `worker/ig_client.py` | Meta Graph API `v27.0` client (Page token resolution via `/me/accounts`, secret redaction, 950-char chunking) |
| `scripts/ubuwrk` | Termux/Ubuntu wake & `argv`-safe execution wrapper |
| `scripts/termux-boot-ig-worker.sh` | Singleton auto-restart script for `Termux:Boot` |
| `web/` | Interactive landing page & documentation site (Vite + React + Tailwind v4 + 21st.dev `ContainerScroll`) |
| `DESIGN.md` | Locked color, typography, spacing, and anti-slop design specification |

## Security Model

- **Zero credentials in git:** All secrets live in Vercel Environment Variables and your local `~/.config/ig-agy-bridge/.env` (`chmod 600`). `.gitignore` excludes `.env*`, `.vercel/`, `state.json`, and logs.
- **Raw-body HMAC-SHA256:** Every webhook POST is verified in constant time with `crypto.timingSafeEqual` against the raw request buffer before JSON parsing.
- **Fail-closed owner allowlist:** With `DISCOVERY_MODE=false` and `ALLOWED_IGSID` set, unauthorized senders are dropped at both the relay and the worker. In `DISCOVERY_MODE=true`, the worker replies with your IGSID and never executes `agy`.
- **No auto-rerun on crash:** Jobs stuck in `processing` for over 10 minutes are marked `failed` and reported back to you in DM instead of silently re-running side effects.
- **Validated ephemeral screenshots:** `SEND_IMAGE:` reads are restricted to `/root` and `/tmp`, blocked from `.ssh`, `.config`, `.gnupg`, `.aws`, `.env`, and `.gemini`, verified against PNG/JPEG magic bytes (<= 3 MiB), and expired after 15 minutes.
- **Secret isolation & redaction:** `worker/ig_worker.py` strips Meta/Supabase/worker secrets from child process environments before spawning `ubuwrk`, `video-to-skill`, or `agy`, and `worker/ig_client.py` scrubs Bearer tokens and `access_token=` parameters from HTTP error strings.

## 5-Step Setup Guide

### 1. Create the Supabase Tables
Run [`supabase/schema.sql`](supabase/schema.sql) once in your Supabase SQL Editor. It creates `public.ig_jobs` and `public.ig_media` with RLS locked to `service_role`.

### 2. Generate Your Internal Secrets
```bash
# Shared secret between Vercel Relay and local Termux Worker:
openssl rand -hex 32

# Webhook verify token to paste into Meta Webhooks:
openssl rand -hex 24
```

### 3. Deploy the Relay to Vercel & Configure Environment Variables
Deploy the `relay/` directory to Vercel (root directory = `relay`) and add these Production Environment Variables:

| Variable | Description |
| :--- | :--- |
| `META_APP_SECRET` | Meta App Dashboard → App Settings → Basic → App Secret |
| `META_VERIFY_TOKEN` | Your generated 24-byte hex verify token |
| `BRIDGE_WORKER_SECRET` | Your generated 32-byte hex worker Bearer secret |
| `SUPABASE_URL` | Your Supabase project URL (`https://<project-ref>.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key (server-side only) |
| `PUBLIC_RELAY_URL` | Your deployed Vercel URL (`https://<your-relay-domain>`) |
| `DISCOVERY_MODE` | Set `true` for your first `"hi"` DM to get your IGSID, then switch to `false` |
| `ALLOWED_IGSID` | Your personal Instagram Scoped User ID returned by discovery mode |

> **Note:** Redeploy production in Vercel after updating environment variables.

### 4. Configure Meta Webhooks & Subscribe Your Account
1. In Meta for Developers, configure Instagram Messaging Webhooks:
   - **Callback URL:** `https://<your-relay-domain>/api/webhook`
   - **Verify Token:** your `META_VERIFY_TOKEN`
   - **Object / Field:** `instagram` → `messages`
2. In Development Mode, add your personal Instagram account under **App Roles → Instagram Testers** and accept the invite inside Instagram Settings.
3. On the bot's Instagram mobile app, enable **Settings → Messages and story replies → Message controls → Allow access to messages**.
4. Install `scripts/ubuwrk` in Termux and Ubuntu, create your local worker config in Termux (outside proot), and subscribe your account once:

```bash
BRIDGE_DIR="$PREFIX/var/lib/proot-distro/containers/ubuntu/rootfs/root/ig-agy-bridge"
install -m 755 "$BRIDGE_DIR/scripts/ubuwrk" "$PREFIX/bin/ubuwrk"
proot-distro login ubuntu -- install -m 755 /root/ig-agy-bridge/scripts/ubuwrk /usr/local/bin/ubuwrk

mkdir -p ~/.config/ig-agy-bridge && chmod 700 ~/.config/ig-agy-bridge
cp "$BRIDGE_DIR/.env.example" ~/.config/ig-agy-bridge/.env
chmod 600 ~/.config/ig-agy-bridge/.env
# Edit ~/.config/ig-agy-bridge/.env with your own values (never commit it)

python3 "$BRIDGE_DIR/worker/ig_worker.py" --subscribe
```

### 5. Start the Local Worker (and Optional `Termux:Boot`)
```bash
python3 "$BRIDGE_DIR/worker/ig_worker.py"
```

To auto-start on phone boot with `Termux:Boot`:
```bash
mkdir -p ~/.termux/boot
cp "$BRIDGE_DIR/scripts/termux-boot-ig-worker.sh" ~/.termux/boot/start-ig-agy-worker.sh
chmod +x ~/.termux/boot/start-ig-agy-worker.sh
```

## DM Commands
- **Send any Instagram Reel / YouTube / Facebook link** → wakes Ubuntu if asleep, extracts transcript + frames locally via `video-to-skill`, verifies repos/skills, and asks `Reply YES or NO`.
- **Reply `YES`** → resumes the exact same Antigravity conversation (`-r <convId>`), installs and verifies, and replies `Done.`.
- **Send `/new`** (or `/reset`) → starts a fresh Antigravity conversation thread.

## Troubleshooting Notes
- **`--server is only supported for interactive local sessions`:** `agy` rejects `--server` when combined with non-interactive `-p` print mode. `worker/ig_worker.py` never passes `--server` with `-p`; `ubuwrk --wake` still keeps the local Ubuntu environment and shared server warm.
- **No Page matched `IG_ACCOUNT_ID`:** Ensure your Meta System User is assigned to the linked Facebook Page with `pages_show_list`, `pages_manage_metadata`, `instagram_basic`, and `instagram_manage_messages`.

## Running Tests & Landing Page

```bash
# Relay tests (Node.js built-in test runner)
node --test relay/test_relay.mjs

# Worker tests (Python 3 unittest)
python3 -m unittest discover -s worker -p 'test_*.py' -v

# Landing page (Vite + React + Tailwind v4)
cd web && npm install && npm run dev
```

## License
MIT — see [`LICENSE`](LICENSE).
