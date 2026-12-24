export const REPO_URL = "https://github.com/kayo-isle69/ig-agy-bridge";

export type BridgeScenarioId = "reel" | "approve" | "reset";

export interface DmMessage {
  from: "user" | "bot";
  text: string;
  time: string;
  attachment?: {
    kind: "reel" | "image";
    label: string;
  };
}

export interface TraceEntry {
  component: string;
  status: string;
  command: string;
  detail?: string;
}

export interface BridgeScenario {
  id: BridgeScenarioId;
  label: string;
  summaryTag: string;
  sessionNote: string;
  messages: DmMessage[];
  trace: TraceEntry[];
}

export const SCENARIOS: BridgeScenario[] = [
  {
    id: "reel",
    label: "Send a Reel",
    summaryTag: "vid2skill local ($0 API)",
    sessionNote: "conv_84f2 persisted in state.json",
    messages: [
      {
        from: "user",
        time: "14:12",
        attachment: { kind: "reel", label: "instagram.com/reel/DfEes-hh0ot/" },
        text: "Check the CLI tool shown in this video.",
      },
      {
        from: "bot",
        time: "14:12",
        text: "Woke Ubuntu/agy. Extracting your Reel locally with video-to-skill...",
      },
      {
        from: "bot",
        time: "14:13",
        text: "Found @21st-dev/cli (MIT) and shadcn registry URLs. Checked package integrity and source repository.\nWant me to install it? Reply YES or NO.",
      },
    ],
    trace: [
      {
        component: "Vercel Relay (POST /api/webhook)",
        status: "200 EVENT_RECEIVED",
        command: "verifyMetaSignature(rawBody, x-hub-signature-256) -> ig_jobs",
        detail: "Echoes dropped. Sender verified against ALLOWED_IGSID.",
      },
      {
        component: "Termux Worker (ubuwrk)",
        status: "awake (shared server)",
        command: "ubuwrk --wake",
        detail: "Starts Ubuntu proot and warms the local Antigravity CLI server.",
      },
      {
        component: "Local Extraction (video-to-skill)",
        status: "0 API calls",
        command: "python3 vid2skill.py <reel_url> --model base --out /root/.cache/ig-agy-bridge/reels/",
        detail: "Extracts Whisper transcript and sampled frames locally on device.",
      },
      {
        component: "Antigravity CLI (agy -p)",
        status: "conv_84f2 saved",
        command: "agy -p <prompt> --output-format json --mode auto",
        detail: "Verifies package license and asks for YES/NO before touching disk.",
      },
    ],
  },
  {
    id: "approve",
    label: "Reply YES",
    summaryTag: "same session (-r conv_84f2)",
    sessionNote: "resumed conv_84f2 without re-waking",
    messages: [
      {
        from: "user",
        time: "14:14",
        text: "YES install it",
      },
      {
        from: "bot",
        time: "14:15",
        text: "Installed @21st-dev/cli globally and verified `21st --help` exits 0.\nDone.",
      },
    ],
    trace: [
      {
        component: "Termux Worker (poll_jobs)",
        status: "claimed job",
        command: "GET /api/jobs (Bearer BRIDGE_WORKER_SECRET)",
        detail: "Atomic PATCH claims oldest pending job in Supabase ig_jobs.",
      },
      {
        component: "Wake Check (ubuwrk --status)",
        status: "already awake",
        command: "is_ubuntu_awake() -> True",
        detail: "Skips cold wake notice and runs directly in the active environment.",
      },
      {
        component: "Antigravity CLI (resume)",
        status: "exit 0",
        command: "agy -p <followup> --output-format json --mode auto -r conv_84f2",
        detail: "Resumes exact conversation context from the previous Reel verification.",
      },
      {
        component: "Meta Graph API (v27.0)",
        status: "message_id returned",
        command: "POST https://graph.facebook.com/v27.0/{page_id}/messages",
        detail: "Resolves linked Page token via /me/accounts and chunks replies <= 950 chars.",
      },
    ],
  },
  {
    id: "reset",
    label: "Screenshot & /new",
    summaryTag: "15-min TTL media proxy",
    sessionNote: "thread cleared via /new",
    messages: [
      {
        from: "user",
        time: "14:21",
        text: "Run visual QA on localhost:3000 and send the mobile screenshot.",
      },
      {
        from: "bot",
        time: "14:22",
        attachment: { kind: "image", label: "mobile-390.png (15-min TTL)" },
        text: "All 4 visual QA checks passed at 390px and 1440px.",
      },
      {
        from: "user",
        time: "14:23",
        text: "/new",
      },
      {
        from: "bot",
        time: "14:23",
        text: "Started a fresh conversation thread. Send a Reel or request anytime.",
      },
    ],
    trace: [
      {
        component: "Worker (extract_send_images)",
        status: "path validated",
        command: "SEND_IMAGE: /tmp/mobile-390.png",
        detail: "Restricts reads to /root and /tmp; blocks .ssh, .config, .gnupg, .aws.",
      },
      {
        component: "Relay (storeTempMedia)",
        status: "PNG magic verified",
        command: "POST /api/jobs { action: 'upload_media' } -> /api/media?id=<64-hex>",
        detail: "Checks 8-byte PNG or 3-byte JPEG header, 3 MiB cap, expires after 15 min.",
      },
      {
        component: "Worker (/new command)",
        status: "state.json updated",
        command: "threads.pop(sender_id, None) && save_state(chmod 600)",
        detail: "Next DM opens a clean Antigravity conversation without restarting the worker.",
      },
    ],
  },
];

export const ARCHITECTURE_LAYERS = [
  {
    name: "Vercel Webhook Relay",
    path: "relay/api/{webhook,jobs,media,health}.js",
    summary:
      "Receives Meta webhook POSTs, checks X-Hub-Signature-256 against the raw body buffer, filters bot echoes and strangers, and exposes a Bearer-authenticated polling endpoint for the worker.",
  },
  {
    name: "Supabase Queue & Temp Media",
    path: "supabase/schema.sql",
    summary:
      "Two tables (`ig_jobs` and `ig_media`) with Row Level Security enabled and zero public policies. Deduplicates webhook retries on `mid`, marks stale 10-minute jobs failed without auto-rerunning side effects, and auto-expires screenshots.",
  },
  {
    name: "Zero-Dependency Termux Worker",
    path: "worker/ig_worker.py + worker/ig_client.py",
    summary:
      "Runs on Python 3 standard library only so Android Termux needs zero pip installs. Polls the relay over HTTPS, maps Ubuntu proot image paths, resolves Page access tokens from a never-expiring System User token, and chunks replies under 950 characters.",
  },
  {
    name: "Ubuntu Wake & Agent Execution",
    path: "scripts/ubuwrk + scripts/termux-boot-ig-worker.sh",
    summary:
      "Wakes Ubuntu proot via `ubuwrk --wake`, extracts Instagram Reels/YouTube/Facebook links locally with `video-to-skill`, and executes `agy -p --output-format json` in one persistent conversation thread per owner.",
  },
];

export const SECURITY_SPECS = [
  {
    title: "Raw-body HMAC-SHA256 verification",
    spec: "Every inbound Meta webhook is verified in constant time with `crypto.timingSafeEqual` against the raw request bytes before JSON parsing.",
  },
  {
    title: "Fail-closed single-owner allowlist",
    spec: "With `DISCOVERY_MODE=false` and `ALLOWED_IGSID` set, every sender outside your allowlist is dropped at the relay and re-checked in the worker. Discovery mode returns your IGSID without ever calling `agy`.",
  },
  {
    title: "Validated ephemeral media uploads",
    spec: "Outbound screenshots are restricted to `/root` and `/tmp`, blocked from `.ssh`/`.config`/`.gnupg`/`.aws`, checked for PNG/JPEG magic bytes under 3 MiB, and served from a 64-hex random token that expires in 15 minutes.",
  },
  {
    title: "Human approval before installs",
    spec: "Reels and tool links trigger local transcript and frame extraction first. The agent checks safety and licensing, sends a concise summary, and waits for your explicit `YES` reply before installing.",
  },
];

export const SETUP_STEPS = [
  {
    step: 1,
    title: "Create the two Supabase tables",
    description:
      "Paste `supabase/schema.sql` into your Supabase SQL Editor. Both `ig_jobs` and `ig_media` lock RLS to the `service_role` key only.",
    command: "cat supabase/schema.sql",
  },
  {
    step: 2,
    title: "Generate internal secrets",
    description:
      "Create a shared Bearer token for the relay-to-worker channel and a webhook verify token for Meta.",
    command:
      "# Shared relay <-> worker secret\nopenssl rand -hex 32\n\n# Meta webhook verify token\nopenssl rand -hex 24",
  },
  {
    step: 3,
    title: "Deploy the relay to Vercel and set environment variables",
    description:
      "Deploy `relay/` on Vercel and set `META_APP_SECRET`, `META_VERIFY_TOKEN`, `BRIDGE_WORKER_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `PUBLIC_RELAY_URL`. Start with `DISCOVERY_MODE=true` to grab your IGSID on your first DM, then lock `ALLOWED_IGSID` and set `DISCOVERY_MODE=false`.",
    command: "cd relay && npx vercel --prod",
  },
  {
    step: 4,
    title: "Configure Meta Webhooks and subscribe your account",
    description:
      "Point Meta Webhooks (`instagram` object, `messages` field) to `https://<your-relay>/api/webhook`. Copy `.env.example` to `~/.config/ig-agy-bridge/.env`, fill in your Meta/Supabase/relay values, then run `--subscribe` once from Termux.",
    command:
      "mkdir -p ~/.config/ig-agy-bridge\nchmod 700 ~/.config/ig-agy-bridge\ncp .env.example ~/.config/ig-agy-bridge/.env\nchmod 600 ~/.config/ig-agy-bridge/.env\n${EDITOR:-nano} ~/.config/ig-agy-bridge/.env\npython3 worker/ig_worker.py --subscribe",
  },
  {
    step: 5,
    title: "Start the Termux wake worker (and optional boot hook)",
    description:
      "Launch the zero-dependency Python polling loop in Termux, or copy `scripts/termux-boot-ig-worker.sh` into `~/.termux/boot/` for automatic restart on reboot.",
    command:
      "# Run relay and worker test suites first\nnode --test relay/test_relay.mjs\npython3 -m unittest discover -s worker -p 'test_*.py' -v\n\n# Start the polling worker\npython3 worker/ig_worker.py",
  },
];

export const FAQ_ITEMS = [
  {
    question: "Why does the worker run `agy -p` without `--server`?",
    answer:
      "Antigravity CLI only allows `--server` in interactive local terminal sessions and exits with an error when combined with non-interactive `-p` print mode. `ubuwrk --wake` still warms Ubuntu and the shared CLI server in the background, while `call_agy()` invokes `agy -p ... --output-format json --mode auto` cleanly.",
  },
  {
    question: "How does authentication stay alive without manual token refreshes?",
    answer:
      "The worker uses a never-expiring Meta Business System User Access Token (`META_SYSTEM_USER_TOKEN`) and resolves the linked Facebook Page ID and Page access token via `GET /me/accounts` on `graph.facebook.com/v27.0`, caching it in memory and redacting tokens from any error logs.",
  },
  {
    question: "What happens if Termux sleeps or restarts mid-request?",
    answer:
      "On the next poll, `/api/jobs` marks any `processing` job older than 10 minutes as `failed` and returns it in `staleJobs`. The worker notifies you in DM instead of automatically re-running a potentially side-effectful command.",
  },
  {
    question: "Does this repository contain any credentials or hosted keys?",
    answer:
      "None. All secrets live in Vercel environment variables and your local `~/.config/ig-agy-bridge/.env` (`chmod 600`). `.gitignore` excludes `.env`, `.vercel/`, `state.json`, and log files.",
  },
];
