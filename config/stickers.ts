/**
 * Sticker workflow
 * ----------------
 * 1. STICKER_ALLOWLIST: Imgflip template names to PROCESS (exact name, case-insensitive).
 *    Only templates in Imgflip's free "get_memes" list (its ~100 most popular) can be found.
 *    "Doge" and "Grumpy Cat" are not in that list, so they are skipped with a warning.
 * 2. Run `npm run stickers`. It writes scripts/.cache/contact-sheet.html showing every
 *    processed sticker (cutout and framed versions) next to its raw source.
 * 3. Open the sheet, then copy the ids you like into APPROVED_STICKER_IDS below.
 *    - cutout version:  the Imgflip template id, e.g. "181913649"
 *    - framed version:  the id plus "-framed",    e.g. "181913649-framed"
 * 4. Run `npm run stickers` again. Only approved ids reach public/stickers/manifest.json.
 *    Order matters: the first ids land top-left on the page, then top-right, and so on.
 */
export const STICKER_ALLOWLIST: readonly string[] = [
  "Doge",
  "Grumpy Cat",
  "Surprised Pikachu",
  "Futurama Fry",
  "Mocking Spongebob",
  "Roll Safe Think About It",
  "Laughing Leo",
  "Bad Luck Brian",
  "Disaster Girl",
  "Hide the Pain Harold",
  "This Is Fine",
  "Evil Kermit",
  "Monkey Puppet",
  "One Does Not Simply",
  "Ancient Aliens",
  "Sad Pablo Escobar",
  "Waiting Skeleton",
  "Squidward window",
  "Oprah You Get A",
  "Pawn Stars Best I Can Do",
  "Gus Fring we are not the same",
  "Star Wars Yoda",
  "Clown Applying Makeup",
  "Y'all Got Any More Of That",
];

/**
 * Ids approved from the contact sheet, in page order: the first two go in the left
 * column (top to bottom), the next two in the right column. The mobile row uses the first three.
 *   155067746  Surprised Pikachu    (cutout)
 *   61520      Futurama Fry         (cutout)
 *   89370399   Roll Safe            (cutout)
 *   61585      Bad Luck Brian       (cutout)
 */
export const APPROVED_STICKER_IDS: readonly string[] = ["155067746", "61520", "89370399", "61585"];
