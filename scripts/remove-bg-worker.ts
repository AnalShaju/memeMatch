/**
 * Background removal worker: `tsx scripts/remove-bg-worker.ts <in.png> <out.png>`
 *
 * Runs in its own process because @imgly/background-removal-node bundles an
 * older sharp/libvips that segfaults when loaded next to our sharp.
 */
import fs from "node:fs/promises";
import { removeBackground } from "@imgly/background-removal-node";

async function main(): Promise<void> {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error("usage: remove-bg-worker <in.png> <out.png>");
  const png = await fs.readFile(input);
  const blob = await removeBackground(new Blob([new Uint8Array(png)], { type: "image/png" }), {
    output: { format: "image/png" },
  });
  await fs.writeFile(output, Buffer.from(await blob.arrayBuffer()));
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
