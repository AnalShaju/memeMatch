import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const FIXTURES = path.join(__dirname, "fixtures");
const TMP = path.join(__dirname, ".tmp");

/**
 * Chrome's fake camera plays a file of back-to-back JPEG frames (.mjpeg). Build one from the
 * smiling fixture, and generate the landscape (no face) fixture if it is missing.
 */
export default async function globalSetup(): Promise<void> {
  await fs.mkdir(TMP, { recursive: true });

  const face = path.join(FIXTURES, "smiling.jpg");
  try {
    await fs.access(face);
  } catch {
    throw new Error(`Missing tests/fixtures/smiling.jpg. See tests/fixtures/README.md.`);
  }
  const frame = await sharp(face).resize(640, 480, { fit: "cover", position: "attention" }).jpeg({ quality: 90, progressive: false }).toBuffer();
  await fs.writeFile(path.join(TMP, "face.mjpeg"), Buffer.concat(Array.from({ length: 30 }, () => frame)));

  const landscape = path.join(FIXTURES, "landscape.jpg");
  try {
    await fs.access(landscape);
  } catch {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
      <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a90d9"/><stop offset="1" stop-color="#cfe8ff"/></linearGradient></defs>
      <rect width="1200" height="800" fill="url(#sky)"/>
      <circle cx="950" cy="170" r="70" fill="#ffe500"/>
      <path d="M0 520 Q250 380 520 500 T1200 470 V800 H0Z" fill="#5a8f3c"/>
      <path d="M0 640 Q300 540 640 640 T1200 620 V800 H0Z" fill="#3f6f2a"/>
    </svg>`;
    await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(landscape);
  }
}
