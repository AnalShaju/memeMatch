import manifest from "@/public/stickers/manifest.json";
import StickerCell, { EmptyStickerWarning } from "@/components/StickerCell";

interface StickerEntry {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  source: string;
}

const STICKERS: readonly StickerEntry[] = manifest;

/**
 * Stickers live in grid cells next to the drop zone (see UploadCard), never
 * absolutely positioned, so they cannot overlap each other. Every approved
 * sticker went through the same pipeline: halftone image, solid white outline,
 * thin ink outline, identical height.
 *
 * Safety net: with an empty manifest nothing is rendered (the grid still gets
 * empty cells so the drop zone keeps its column) and the cause is logged. If an
 * individual image fails to load, StickerCell hides it and logs the cause.
 */

interface Item {
  /** Index into the approved manifest (wraps if fewer stickers are approved). */
  pick: number;
  rotate: number;
  starburst?: boolean;
}

// Slots take the approved stickers in manifest order: left column, then right column.
const LEFT: readonly Item[] = [
  { pick: 0, rotate: -6, starburst: true },
  { pick: 1, rotate: 6 },
];
const RIGHT: readonly Item[] = [
  { pick: 2, rotate: 6 },
  { pick: 3, rotate: -6 },
];
// Mobile: one small row under the drop zone.
const ROW: readonly Item[] = [
  { pick: 0, rotate: -6, starburst: true },
  { pick: 1, rotate: 6 },
  { pick: 2, rotate: -6 },
];

function stickerFor(pick: number): StickerEntry | undefined {
  return STICKERS.length > 0 ? STICKERS[pick % STICKERS.length] : undefined;
}

/**
 * Every sticker image has the same pixel height (width follows the aspect ratio),
 * so giving each the same CSS height (--d) makes them all the same size.
 */
function widthFor(s: StickerEntry): string {
  return `calc(var(--d) * ${(s.width / s.height).toFixed(3)})`;
}

/** Left or right grid column (sm+). Two stickers stacked with a 32px gap. */
export function StickerColumn({ side }: { side: "left" | "right" }) {
  if (STICKERS.length === 0) {
    // Keep the grid track so the drop zone stays in the centre column.
    return (
      <div aria-hidden="true" className="hidden sm:block">
        {side === "left" && <EmptyStickerWarning />}
      </div>
    );
  }
  const items = side === "left" ? LEFT : RIGHT;
  return (
    <div
      aria-hidden="true"
      className={`hidden flex-col gap-8 sm:flex ${side === "left" ? "items-end" : "items-start"}`}
    >
      {items.map((item) => {
        const s = stickerFor(item.pick);
        if (!s) return null;
        return (
          <StickerCell
            key={`${side}-${item.pick}`}
            name={s.name}
            src={s.src}
            width={s.width}
            height={s.height}
            rotate={item.rotate}
            starburst={item.starburst}
            side={side}
            cssWidth={widthFor(s)}
            maxWidth="100%"
            // pull 6px toward the drop zone so it only just touches the edge
            className={side === "left" ? "mr-[-6px]" : "ml-[-6px]"}
          />
        );
      })}
    </div>
  );
}

/** Mobile row (under sm): 3 small stickers, same height, centred under the drop zone. */
export function StickerRow() {
  if (STICKERS.length === 0) return null; // nothing to show, and no empty gap
  return (
    <div aria-hidden="true" className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-6 [--d:72px] sm:hidden">
      {ROW.map((item) => {
        const s = stickerFor(item.pick);
        if (!s) return null;
        return (
          <StickerCell
            key={`row-${item.pick}`}
            name={s.name}
            src={s.src}
            width={s.width}
            height={s.height}
            rotate={item.rotate}
            starburst={item.starburst}
            side="center"
            cssWidth={widthFor(s)}
            maxWidth="96px"
          />
        );
      })}
    </div>
  );
}
