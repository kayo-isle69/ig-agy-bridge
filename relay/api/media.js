import { getTempMedia } from "../lib/store.js";

export async function GET(request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("id") || "";

  try {
    const media = await getTempMedia(token);
    if (!media) {
      return new Response("Not Found", { status: 404 });
    }
    const buf = Buffer.from(media.data_base64, "base64");
    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": media.content_type,
        "Content-Length": String(buf.length),
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (err) {
    console.error("media fetch error:", err.message);
    return new Response("Internal Error", { status: 500 });
  }
}
