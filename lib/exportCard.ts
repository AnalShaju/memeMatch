import { toPng } from "html-to-image";

const CREAM = "#FFF8ED";
/** The card's hard shadow is 12px, so the export gets a 12px margin to keep it. */
const MARGIN = 12;

export const FILE_NAME = "memematch-result.png";

async function waitForImages(node: HTMLElement): Promise<void> {
  await document.fonts?.ready;
  const images = Array.from(node.querySelectorAll("img"));
  await Promise.all(
    images.map(async (img) => {
      try {
        await img.decode();
      } catch {
        throw new Error("An image in the card could not be loaded.");
      }
    }),
  );
}

/** Renders the card to a PNG blob (3x, cream background). */
export async function cardToBlob(node: HTMLElement): Promise<Blob> {
  await waitForImages(node);
  const dataUrl = await toPng(node, {
    pixelRatio: 3,
    cacheBust: true,
    backgroundColor: CREAM,
    width: node.offsetWidth + MARGIN * 2,
    height: node.offsetHeight + MARGIN * 2,
    // width/height/backgroundColor above also land on the cloned card itself, so pin it
    // back to its real size and white fill; only the canvas gets the larger size and cream.
    style: {
      margin: `${MARGIN}px`,
      transform: "none",
      width: `${node.offsetWidth}px`,
      height: `${node.offsetHeight}px`,
      backgroundColor: "#ffffff",
    },
  });
  return (await fetch(dataUrl)).blob();
}

export function downloadBlob(blob: Blob, fileName = FILE_NAME): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Native share sheet with the PNG when the browser supports files; otherwise false. */
export async function shareBlob(blob: Blob, fileName = FILE_NAME): Promise<boolean> {
  const file = new File([blob], fileName, { type: "image/png" });
  if (typeof navigator.canShare !== "function" || !navigator.canShare({ files: [file] })) return false;
  await navigator.share({ files: [file] });
  return true;
}
