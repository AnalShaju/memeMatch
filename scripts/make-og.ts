/**
 * Makes public/og.png, the 1200x630 share preview (cream background, yellow title block, lavender block).
 * Run: npm run og      (only needed if you change the design; the PNG is committed)
 */
import path from "node:path";
import sharp from "sharp";

const FONT = "Arial Black, Impact, Helvetica, sans-serif";
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#fff8ed"/>
  <rect x="0" y="0" width="1200" height="630" fill="none" stroke="#111" stroke-width="14"/>
  <!-- lavender block, behind -->
  <rect x="720" y="150" width="380" height="380" fill="#111" transform="translate(14 14) rotate(5 910 340)"/>
  <rect x="720" y="150" width="380" height="380" fill="#c78bff" stroke="#111" stroke-width="8" transform="rotate(5 910 340)"/>
  <!-- a simple face on the lavender block -->
  <g transform="rotate(5 910 340)" fill="none" stroke="#111" stroke-width="10" stroke-linecap="round">
    <circle cx="850" cy="300" r="14" fill="#111"/><circle cx="970" cy="300" r="14" fill="#111"/>
    <path d="M830 390 Q910 470 990 390"/>
  </g>
  <!-- yellow title block -->
  <rect x="86" y="150" width="620" height="200" fill="#111" transform="translate(14 14) rotate(-2 396 250)"/>
  <rect x="86" y="150" width="620" height="200" fill="#ffe500" stroke="#111" stroke-width="8" transform="rotate(-2 396 250)"/>
  <text x="396" y="276" text-anchor="middle" font-family="${FONT}" font-size="82" fill="#111" transform="rotate(-2 396 250)">MemeMatch</text>
  <text x="96" y="450" font-family="${FONT}" font-size="46" fill="#111">Find the meme</text>
  <text x="96" y="510" font-family="${FONT}" font-size="46" fill="#111">that looks like you.</text>
  <text x="96" y="568" font-family="Helvetica, Arial, sans-serif" font-weight="bold" font-size="28" fill="#111">Free. Your photo stays in your browser.</text>
</svg>`;

sharp(Buffer.from(svg))
  .png()
  .toFile(path.join(__dirname, "..", "public", "og.png"))
  .then((info) => console.log(`public/og.png ${info.width}x${info.height}, ${(info.size / 1024).toFixed(0)} KB`));
