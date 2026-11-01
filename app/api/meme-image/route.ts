/**
 * GET /api/meme-image?url=: same-origin proxy for Imgflip meme images, so the share card
 * can be exported to PNG without CORS errors. Only https://i.imgflip.com/ URLs are allowed.
 * Takes no photo, only a meme URL.
 */

const ALLOWED_PREFIX = "https://i.imgflip.com/";
const MAX_BYTES = 5 * 1024 * 1024;

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url") ?? "";

  // The prefix check alone is not enough ("https://i.imgflip.com@evil.com/" starts with it),
  // so also require the parsed host to be exactly i.imgflip.com with no credentials or port.
  let target: URL | null = null;
  try {
    target = new URL(raw);
  } catch {
    // falls through to the 400 below
  }
  if (
    !raw.startsWith(ALLOWED_PREFIX) ||
    !target ||
    target.protocol !== "https:" ||
    target.hostname !== "i.imgflip.com" ||
    target.port !== "" ||
    target.username !== "" ||
    target.password !== ""
  ) {
    return new Response("Only https://i.imgflip.com/ images are allowed.", { status: 400 });
  }

  const upstream = await fetch(target, {
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    // Some CDNs refuse requests with no identifying User-Agent, which is what a server-side fetch sends by default.
    headers: { "user-agent": "MemeMatch/1.0 (meme image proxy)", accept: "image/*" },
  }).catch(() => null);
  const type = upstream?.headers.get("content-type") ?? "";
  if (!upstream || !upstream.ok || !upstream.body || !type.startsWith("image/")) {
    return new Response("Could not load that image.", { status: 502 });
  }

  const declared = Number(upstream.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) {
    void upstream.body.cancel();
    return new Response("Image too large.", { status: 413 });
  }

  // Stream the bytes through, cutting the stream off if it grows past the limit.
  let sent = 0;
  const limited = upstream.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        sent += chunk.byteLength;
        if (sent > MAX_BYTES) controller.error(new Error("Image too large"));
        else controller.enqueue(chunk);
      },
    }),
  );

  return new Response(limited, {
    headers: {
      "content-type": type,
      "cache-control": "public, max-age=86400, immutable",
    },
  });
}
