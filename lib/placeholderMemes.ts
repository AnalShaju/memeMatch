import type { MemeMatch } from "@/lib/types";

/** The placeholder meme for /result?demo=1 (a same-origin file already in /public/stickers). Its score is set by the demo. */
export const PLACEHOLDER_MEME: Omit<MemeMatch, "score"> = {
  id: "89370399",
  name: "Roll Safe Think About It",
  src: "/stickers/roll-safe-think-about-it.png",
  label: "smug",
  title: "The Big Brain",
  blurb: "Can't lose if you plan ahead.",
};
