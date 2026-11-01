/**
 * The share card is exported to PNG in the browser, which fails on cross-origin
 * images. Imgflip URLs are therefore routed through our own same-origin proxy
 * (app/api/meme-image, which only allows i.imgflip.com). Local paths pass through.
 */
export function memeSrc(url: string): string {
  try {
    if (new URL(url).hostname === "i.imgflip.com") {
      return `/api/meme-image?url=${encodeURIComponent(url)}`;
    }
  } catch {
    // Relative path such as /memes/x.png: already same-origin.
  }
  return url;
}
