import type { ExpressionLabel } from "../lib/types";

/**
 * Hand-assigned labels per Imgflip template id, chosen by reading the template's name and looking at
 * its image. Each entry is [primary, ...secondaries]:
 *   - the primary label always gets weight 1.0,
 *   - up to 2 secondaries, each with a weight from 0.3 (a hint of it) to 0.6 (clearly part of it).
 * Example: a smug-but-grinning meme is ["smug", ["happy", 0.4]].
 *
 * Templates not listed here are left out on purpose (no readable face or emotion).
 * To add new templates: run `npm run labels -- --list` to see unlabeled candidates,
 * add their ids below, then run `npm run labels`.
 */
export type LabelSpec = [primary: ExpressionLabel, ...secondaries: [label: ExpressionLabel, weight: number][]];

export const MEME_LABELS: Record<string, LabelSpec> = {
  // happy
  "91538330": ["happy", ["shocked", 0.4]], // X, X Everywhere (Woody and Buzz, excited)
  "28251713": ["happy", ["shocked", 0.4]], // Oprah You Get A
  "259237855": ["happy", ["smug", 0.4], ["cringe", 0.3]], // Laughing Leo

  // shocked
  "505705955": ["shocked", ["happy", 0.3]], // Absolute Cinema (hands up, awed)
  "224514655": ["shocked", ["cringe", 0.4]], // Anime Girl Hiding from Terminator (scared)
  "360597639": ["shocked", ["confused", 0.4]], // whe i'm in a competition and my opponent is (Squidward, eyes bugged)
  "124055727": ["shocked", ["confused", 0.4], ["cringe", 0.3]], // Y'all Got Any More Of That

  // smug
  "97984": ["smug", ["happy", 0.3]], // Disaster Girl
  "129242436": ["smug", ["judging", 0.4], ["neutral", 0.3]], // Change My Mind
  "102156234": ["smug", ["judging", 0.4]], // Mocking Spongebob
  "178591752": ["smug", ["happy", 0.3], ["neutral", 0.3]], // Tuxedo Winnie The Pooh
  "370867422": ["smug", ["cringe", 0.4]], // Megamind peeking
  "89370399": ["smug", ["judging", 0.3], ["neutral", 0.3]], // Roll Safe Think About It
  "163573": ["smug", ["happy", 0.5], ["shocked", 0.3]], // Imagination Spongebob
  "84341851": ["smug", ["angry", 0.4]], // Evil Kermit
  "133946291": ["smug", ["happy", 0.4], ["neutral", 0.3]], // You know, I'm something of a scientist myself
  "16464531": ["smug", ["judging", 0.5]], // But That's None Of My Business
  "29562797": ["smug", ["judging", 0.4], ["neutral", 0.3]], // I'm The Captain Now
  "29617627": ["smug", ["judging", 0.4], ["neutral", 0.3]], // Look At Me
  "101716": ["smug", ["happy", 0.5]], // Yo Dawg Heard You
  "221578498": ["smug", ["happy", 0.4]], // Grant Gustin over grave
  "284929871": ["smug", ["tired", 0.4]], // They don't know
  "137501417": ["smug", ["happy", 0.3], ["judging", 0.3]], // Friendship ended

  // judging
  "181913649": ["judging", ["smug", 0.4]], // Drake Hotline Bling
  "91998305": ["judging", ["smug", 0.4], ["happy", 0.3]], // Drake Blank
  "129315248": ["judging", ["smug", 0.4]], // No - Yes
  "61579": ["judging", ["smug", 0.5], ["neutral", 0.3]], // One Does Not Simply
  "77045868": ["judging", ["neutral", 0.4]], // Pawn Stars Best I Can Do
  "110163934": ["judging", ["tired", 0.4]], // I Bet He's Thinking About Other Women
  "61520": ["judging", ["confused", 0.5], ["neutral", 0.3]], // Futurama Fry (suspicious squint)
  "21735": ["judging", ["neutral", 0.4]], // The Rock Driving

  // confused
  "101470": ["confused", ["smug", 0.4], ["neutral", 0.3]], // Ancient Aliens
  "110133729": ["confused", ["judging", 0.3]], // spiderman pointing at spiderman
  "92084495": ["confused", ["angry", 0.3]], // Charlie Conspiracy
  "61556": ["confused", ["shocked", 0.4]], // Grandma Finds The Internet
  "316466202": ["confused", ["neutral", 0.4]], // where monkey
  "177682295": ["confused", ["shocked", 0.4]], // You Guys are Getting Paid

  // tired
  "67452763": ["tired", ["neutral", 0.5]], // Squidward window
  "99683372": ["tired", ["neutral", 0.3]], // Sleeping Shaq
  "371619279": ["tired", ["confused", 0.5]], // Megamind no bitches (sad)
  "20007896": ["tired", ["neutral", 0.4]], // c'mon do something

  // angry
  "188390779": ["angry", ["confused", 0.3]], // Woman Yelling At Cat
  "438680": ["angry", ["judging", 0.4]], // Batman Slapping Robin
  "216523697": ["angry", ["judging", 0.4]], // All My Homies Hate
  "234202281": ["angry", ["judging", 0.5]], // AJ Styles & Undertaker
  "3218037": ["angry", ["tired", 0.5]], // This Is Where I'd Put My Trophy If I Had One (calm, then furious)

  // cringe
  "27813981": ["cringe", ["happy", 0.4], ["tired", 0.3]], // Hide the Pain Harold
  "148909805": ["cringe", ["confused", 0.4], ["neutral", 0.3]], // Monkey Puppet
  "61585": ["cringe", ["happy", 0.4]], // Bad Luck Brian
  "101956210": ["cringe", ["shocked", 0.3]], // Whisper and Goosebumps
  "427308417": ["cringe", ["shocked", 0.5]], // 0 days without (Lenny, Simpsons)

  // neutral
  "222403160": ["neutral", ["tired", 0.3]], // Bernie I Am Once Again Asking For Your Support
  "224015000": ["neutral", ["tired", 0.3]], // Bernie Sanders Once Again Asking
  "14371066": ["neutral", ["judging", 0.3]], // Star Wars Yoda
  "354700819": ["neutral", ["tired", 0.4]], // Two guys on a bus
};

/**
 * Memes where MediaPipe "finds a face" but the fingerprint would be misleading, so they match on labels only.
 * (Animals, puppets, cartoons and CGI, and images made of panels with different expressions.)
 */
export const NO_FINGERPRINT: Record<string, string> = {
  "14371066": "Star Wars Yoda: a CGI character, not a human face",
  "148909805": "Monkey Puppet: a puppet animal",
  "91538330": "X, X Everywhere: animated toys",
  "181913649": "Drake Hotline Bling: two panels with opposite expressions, only one was read",
  "99683372": "Sleeping Shaq: two panels (asleep / intense), only one was read",
};
