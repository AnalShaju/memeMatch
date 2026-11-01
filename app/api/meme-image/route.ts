const ALLOWED_HOST = "i.imgflip.com";
const MAX_BYTES = 5 * 1024 * 1024;

/** Same-origin proxy for Imgflip images so the share card can be exported without CORS errors. */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url");
  let target: URL;
  try {
    target = new URL(raw ?? "");
  } catch {
    return new Response("Bad url", { status: 400 });
  }
  if (target.protocol !== "https:" || target.hostname !== ALLOWED_HOST || target.port !== "") {
    return new Response("Host not allowed", { status: 403 });
  }

  const upstream = await fetch(target, { redirect: "error" }).catch(() => null);
  const type = upstream?.headers.get("content-type") ?? "";
  if (!upstream || !upstream.ok || !type.startsWith("image/")) {
    return new Response("Upstream error", { status: 502 });
  }
  const body = await upstream.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return new Response("Too large", { status: 502 });

  return new Response(body, {
    headers: { "content-type": type, "cache-control": "public, max-age=86400, immutable" },
  });
}
