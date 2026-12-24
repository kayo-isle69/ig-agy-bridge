export async function GET() {
  return new Response(
    JSON.stringify({
      ok: true,
      service: "ig-agy-bridge-relay",
      apiMode: "instagram-facebook-login (graph.facebook.com)",
      configured: {
        metaAppSecret: Boolean(process.env.META_APP_SECRET || process.env.IG_APP_SECRET),
        metaVerifyToken: Boolean(process.env.META_VERIFY_TOKEN || process.env.IG_VERIFY_TOKEN),
        workerSecret: Boolean(process.env.BRIDGE_WORKER_SECRET),
        supabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
        allowlistSet: Boolean(process.env.ALLOWED_IGSID),
        discoveryMode: process.env.DISCOVERY_MODE === "true"
      }
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }
  );
}
