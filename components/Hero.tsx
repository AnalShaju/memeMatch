import { StickerColumn, StickerRow } from "@/components/StickerField";
import UploadCard from "@/components/UploadCard";

/** Three short black strokes fanning out from the slab's top-left corner. */
function Sparks() {
  const angles = [-98, -135, -172]; // degrees, y axis points down
  const lines = angles.map((deg) => {
    const a = (deg * Math.PI) / 180;
    const [cx, cy] = [40, 40];
    const r0 = 12;
    const r1 = 26;
    return `M${(cx + r0 * Math.cos(a)).toFixed(1)} ${(cy + r0 * Math.sin(a)).toFixed(1)}L${(cx + r1 * Math.cos(a)).toFixed(1)} ${(cy + r1 * Math.sin(a)).toFixed(1)}`;
  });
  return (
    <svg
      viewBox="0 0 44 44"
      aria-hidden="true"
      className="absolute -left-4 -top-9 h-11 w-11 sm:-left-8 sm:-top-10 sm:h-14 sm:w-14"
      fill="none"
      stroke="#111"
      strokeWidth="4"
      strokeLinecap="round"
    >
      {lines.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export default function Hero() {
  return (
    <section aria-labelledby="hero-title" className="flex flex-col items-center text-center">
      {/* Slab: wrapper carries rotation + hard shadow, so the clip-path never cuts them off. */}
      <div className="relative mt-5 w-full max-w-[1000px] sm:mt-10">
        <Sparks />
        <div className="slab">
          <div className="slab-outer">
            <div className="slab-inner px-4 py-5 sm:px-10 sm:py-10">
              <h1
                id="hero-title"
                className="font-heading text-[clamp(34px,10vw,48px)] leading-[0.95] sm:text-[clamp(44px,7.4vw,88px)]"
              >
                Find the meme that looks like{" "}
                <span className="relative inline-block">
                  you
                  <svg
                    viewBox="0 0 120 14"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="absolute -bottom-2 left-0 h-3 w-full"
                    fill="none"
                    stroke="#111"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 9C15 2 25 12 38 6S60 3 72 8s28 3 45-4" vectorEffect="non-scaling-stroke" />
                    <path d="M12 12c20-3 45-1 70-3" vectorEffect="non-scaling-stroke" />
                  </svg>
                </span>
              </h1>
            </div>
          </div>
        </div>
      </div>

      {/* Tagline overlaps the slab's bottom edge by about 12px (about 6px on phones, to stay tucked under it). */}
      <p className="relative z-10 -mt-1.5 max-w-[700px] text-balance rotate-[1.5deg] rounded-sm border-[3px] border-ink bg-white px-4 py-3 text-base font-bold leading-snug shadow-[5px_5px_0_#111] max-[359px]:py-2 sm:-mt-3 sm:text-[20px]">
        Upload a selfie and find the meme that matches your mood.
      </p>

      <UploadCard
        left={<StickerColumn side="left" />}
        right={<StickerColumn side="right" />}
        row={<StickerRow />}
      />
    </section>
  );
}
