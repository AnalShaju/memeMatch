/**
 * Downloads the image model's files (lib/clipConfig.ts) into public/models/<model id>/ for SELF-HOSTING.
 * Run: npm run model:download      then build with NEXT_PUBLIC_CLIP_HOSTING=self
 *
 * You only need this when you do not want visitors to contact Hugging Face. By default the model is loaded from the
 * Hugging Face hub and these files are not in the repo (public/models/*\/ is git-ignored, except ort/).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { CLIP, hubUrl, WEIGHTS_FILE } from "../lib/clipConfig";

async function main(): Promise<void> {
  const dir = path.join(__dirname, "..", "public", "models", ...CLIP.model.split("/"));
  const files = ["config.json", "preprocessor_config.json", WEIGHTS_FILE];
  for (const file of files) {
    const out = path.join(dir, file);
    await fs.mkdir(path.dirname(out), { recursive: true });
    const res = await fetch(hubUrl(file));
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(out, bytes);
    console.log(`${(bytes.length / 1024 / 1024).toFixed(2)} MB  ${path.relative(process.cwd(), out)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
