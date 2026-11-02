import { connection } from "next/server";
import snapshot from "@/data/meme-labels.json";
import { CLIP, HOSTING, hubUrl, WEIGHTS_FILE } from "@/lib/clipConfig";

/**
 * GET /api/health: is everything the matcher depends on actually there?
 * Takes no input and never sees the user's photo.
 *
 * Static files in public/ are NOT on a Vercel function's filesystem (the CDN serves them), so they are
 * checked over HTTP exactly like a browser would fetch them. That also verifies their content types.
 */

interface Check {
  ok: boolean;
  detail: string;
}

const TIMEOUT_MS = 5000;
const MIN_MEMES = 20;
const ORT_FILES = ["ort/ort-wasm-simd-threaded.mjs", "ort/ort-wasm-simd-threaded.wasm"];
/** The model weights: on the Hugging Face hub (default), or this site's own files when self-hosted. */
const weightsFiles = () => {
  const names = ["config.json", "preprocessor_config.json", WEIGHTS_FILE];
  return HOSTING === "hub" ? names.map((n) => hubUrl(n)) : names.map((n) => `/models/${CLIP.model}/${n}`);
};
const MIN_MODEL_BYTES = 1024 * 1024;
/** The files MediaPipe loads: the SIMD build, and the no-SIMD fallback for older browsers. */
const WASM_FILES = [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_nosimd_internal.js",
  "vision_wasm_nosimd_internal.wasm",
];

const SNAPSHOT = snapshot as unknown as { id: string; name: string; url: string; label: string; labels?: Record<string, number> }[];

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
const message = (err: unknown) => (err instanceof Error ? `${err.name}: ${err.message}` : String(err));

/** A check that can never throw: a failure becomes { ok: false, detail }. */
async function check(run: () => Promise<Check> | Check): Promise<Check> {
  try {
    return await run();
  } catch (err) {
    return { ok: false, detail: message(err) };
  }
}

/** HEAD first (cheap); if the server gives no length, GET it and count the bytes. */
async function probe(url: string): Promise<{ status: number; type: string; length: number }> {
  const options = { cache: "no-store" as const, signal: AbortSignal.timeout(TIMEOUT_MS) };
  let res = await fetch(url, { ...options, method: "HEAD" });
  let length = Number(res.headers.get("content-length") ?? 0);
  if (res.ok && !length) {
    res = await fetch(url, options);
    length = (await res.arrayBuffer()).byteLength;
  }
  return { status: res.status, type: res.headers.get("content-type") ?? "", length };
}

const hint = (status: number) =>
  status === 401 || status === 403 ? " (this deployment looks protected: open /api/health in a browser that is allowed in)" : "";

export async function GET(request: Request) {
  await connection();
  const origin = new URL(request.url).origin;
  const sampleUrl = SNAPSHOT[0]?.url ?? "https://i.imgflip.com/30b1gx.jpg";

  const [embeddingsFile, clipFiles, modelFile, wasmFiles, imgflipApi, imgflipImage, memeProxy] = await Promise.all([
    check(async () => {
      const res = await fetch(`${origin}/models/meme-embeddings.json`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS * 2) });
      const list = (await res.json().catch(() => null)) as { embedding?: unknown[] }[] | null;
      const ok = res.ok && Array.isArray(list) && list.length >= MIN_MEMES && list.every((m) => Array.isArray(m.embedding) && m.embedding.length === 512);
      return { ok, detail: `GET /models/meme-embeddings.json -> ${res.status}, ${Array.isArray(list) ? list.length : 0} memes with a 512-number fingerprint (need at least ${MIN_MEMES})${ok ? "" : hint(res.status)}` };
    }),

    check(async () => {
      const files = [...ORT_FILES.map((f) => `${origin}/models/${f}`), ...weightsFiles().map((f) => (f.startsWith("http") ? f : `${origin}${f}`))];
      const results = await Promise.all(files.map(async (file) => ({ file, ...(await probe(file).catch((err) => ({ status: 0, type: message(err), length: 0 }))) })));
      const problems = results.filter((r) => (r.status !== 200 && !(r.status >= 300 && r.status < 400)) || (r.file.endsWith(".wasm") && !r.type.includes("application/wasm")));
      const summary = results.map((r) => `${new URL(r.file).pathname.split("/").slice(-2).join("/")} ${r.status}`).join("; ");
      return { ok: problems.length === 0, detail: problems.length === 0 ? `model ${CLIP.model} (${HOSTING}-hosted): all ${files.length} files reachable: ${summary}` : `PROBLEM with ${problems.map((p) => p.file).join(", ")}: ${summary}${hint(problems[0].status)}` };
    }),

    check(async () => {
      const r = await probe(`${origin}/mediapipe/face_landmarker.task`);
      const ok = r.status === 200 && r.length > MIN_MODEL_BYTES;
      return { ok, detail: `GET /mediapipe/face_landmarker.task -> ${r.status}, ${mb(r.length)}, ${r.type || "no content-type"}${ok ? "" : hint(r.status)}` };
    }),

    check(async () => {
      const results = await Promise.all(
        WASM_FILES.map(async (file) => ({ file, ...(await probe(`${origin}/mediapipe/wasm/${file}`).catch((err) => ({ status: 0, type: message(err), length: 0 }))) })),
      );
      const problems = results.filter((r) => {
        if (r.status !== 200 || r.length === 0) return true;
        return r.file.endsWith(".wasm") && !r.type.includes("application/wasm");
      });
      const summary = results.map((r) => `${r.file} ${r.status} ${r.status === 200 ? mb(r.length) : ""} ${r.type}`.trim()).join("; ");
      return {
        ok: problems.length === 0,
        detail: problems.length === 0 ? `all ${WASM_FILES.length} files served, .wasm as application/wasm: ${summary}` : `PROBLEM with ${problems.map((p) => p.file).join(", ")}: ${summary}${hint(problems[0].status)}`,
      };
    }),

    check(async () => {
      const started = Date.now();
      const res = await fetch("https://api.imgflip.com/get_memes", { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      const json = (await res.json().catch(() => null)) as { success?: boolean; data?: { memes?: unknown[] }; error_message?: string } | null;
      const ok = res.ok && json?.success === true;
      return {
        ok,
        detail: ok
          ? `get_memes success, ${json?.data?.memes?.length ?? 0} templates, ${Date.now() - started} ms`
          : `get_memes -> HTTP ${res.status}, success=${String(json?.success)}${json?.error_message ? `, "${json.error_message}"` : ""}`,
      };
    }),

    check(async () => {
      let res = await fetch(sampleUrl, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "MemeMatch/1.0 (health check)" } });
      if (!res.ok) res = await fetch(sampleUrl, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "MemeMatch/1.0 (health check)" } });
      const type = res.headers.get("content-type") ?? "";
      return { ok: res.status === 200 && type.startsWith("image/"), detail: `${sampleUrl} -> ${res.status}, ${type || "no content-type"}` };
    }),

    // This check goes through our own route, the way the browser does.
    check(async () => {
      const res = await fetch(`${origin}/api/meme-image?url=${encodeURIComponent(sampleUrl)}`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS * 2) });
      const bytes = (await res.arrayBuffer()).byteLength;
      const type = res.headers.get("content-type") ?? "";
      return { ok: res.status === 200 && type.startsWith("image/") && bytes > 1024, detail: `GET /api/meme-image?url=<saved url> -> ${res.status}, ${type || "no content-type"}, ${bytes} bytes${hint(res.status)}` };
    }),
  ]);

  const checks = { embeddingsFile, clipFiles, modelFile, wasmFiles, imgflipApi, imgflipImage, memeProxy };
  const ok = Object.values(checks).every((c) => c.ok);

  return Response.json(
    {
      ok,
      checks,
      deployment: {
        onVercel: Boolean(process.env.VERCEL),
        environment: process.env.VERCEL_ENV ?? "local",
        region: process.env.VERCEL_REGION ?? null,
        // Which commit is live: if this is not your latest commit, the deploy is missing your changes.
        commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
        node: process.version,
      },
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
