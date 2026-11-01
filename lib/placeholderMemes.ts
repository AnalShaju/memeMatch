import type { MemeMatch } from "@/lib/types";

/** Placeholder memes (same-origin files already in /public/stickers). Scores are filled in by findMatch. */
export const PLACEHOLDER_MEMES: readonly Omit<MemeMatch, "score">[] = [
  { id: "89370399", name: "Roll Safe Think About It", src: "/stickers/roll-safe-think-about-it.png", label: "smug" },
  { id: "155067746", name: "Surprised Pikachu", src: "/stickers/surprised-pikachu.png", label: "shocked" },
  { id: "61520", name: "Futurama Fry", src: "/stickers/futurama-fry.png", label: "judging" },
  { id: "61585", name: "Bad Luck Brian", src: "/stickers/bad-luck-brian.png", label: "cringe" },
];
