/**
 * Witty copy per meme, keyed by Imgflip template id. For review: edit freely, then run `npm run labels`.
 *   blurb: a short caption from the meme's well-known meaning (8 words at most, no emoji).
 *   title: a fun name for whoever matches it, like "The Smug Menace". Optional: when a meme has none,
 *          the result shows the title for the detected expression instead.
 * The name of each meme is in the comment so the ids are readable.
 */
export interface MemeCopy {
  blurb: string;
  title?: string;
}

export const MEME_COPY: Record<string, MemeCopy> = {
  // happy
  "91538330": { blurb: "You found it. Now it's everywhere.", title: "The Enthusiast" }, // X, X Everywhere
  "28251713": { blurb: "Everybody gets joy. Absolutely everybody.", title: "The Generous One" }, // Oprah You Get A
  "259237855": { blurb: "Laughing at things you really shouldn't.", title: "The Wine-Glass Cackler" }, // Laughing Leo

  // shocked
  "505705955": { blurb: "Moved beyond words. Hands up anyway.", title: "The Film Buff" }, // Absolute Cinema
  "224514655": { blurb: "Pretending you're not here. Hoping.", title: "The Hider" }, // Anime Girl Hiding from Terminator
  "360597639": { blurb: "Sudden respect for the competition.", title: "The Intimidated" }, // whe i'm in a competition and my opponent is
  "124055727": { blurb: "Asking for more, politely and desperately.", title: "The Hopeful" }, // Y'all Got Any More Of That

  // smug
  "97984": { blurb: "I did that, and I'd do it again.", title: "The Quiet Arsonist" }, // Disaster Girl
  "129242436": { blurb: "Bold opinion. Folding table. Come at me.", title: "The Debate Magnet" }, // Change My Mind
  "102156234": { blurb: "Repeating you in a silly voice.", title: "The Mimic" }, // Mocking Spongebob
  "178591752": { blurb: "Same thing, but fancier.", title: "The Sophisticate" }, // Tuxedo Winnie The Pooh
  "370867422": { blurb: "Lurking with a plan.", title: "The Schemer" }, // Megamind peeking
  "89370399": { blurb: "Can't lose if you plan ahead.", title: "The Big Brain" }, // Roll Safe Think About It
  "163573": { blurb: "Magic is real when you believe.", title: "The Dreamer" }, // Imagination Spongebob
  "84341851": { blurb: "Listening to the voice you shouldn't.", title: "The Bad Idea Fan" }, // Evil Kermit
  "133946291": { blurb: "Allow me to explain, as a scientist.", title: "The Know-It-All" }, // You know, I'm something of a scientist myself
  "16464531": { blurb: "Sips tea. Says nothing. Knows everything.", title: "The Tea Sipper" }, // But That's None Of My Business
  "29562797": { blurb: "Calm takeover. Nobody saw it coming.", title: "The New Boss" }, // I'm The Captain Now
  "29617627": { blurb: "Direct eye contact, total authority.", title: "The Boss" }, // Look At Me
  "101716": { blurb: "A meme inside a meme, obviously.", title: "The Remixer" }, // Yo Dawg Heard You
  "221578498": { blurb: "Peace sign at the worst possible moment.", title: "The Graveside Poser" }, // Grant Gustin over grave
  "284929871": { blurb: "Secretly knowing what nobody else knows.", title: "The Secret Keeper" }, // They don't know
  "137501417": { blurb: "Friendship ended. New best friend acquired.", title: "The Betrayer" }, // Friendship ended

  // judging
  "181913649": { blurb: "Nope to that. Yes to this.", title: "The Picky One" }, // Drake Hotline Bling
  "91998305": { blurb: "Decisions made with a casual hand wave." }, // Drake Blank
  "129315248": { blurb: "Rejects the old, embraces the new.", title: "The Decider" }, // No - Yes
  "61579": { blurb: "Warning you about the impossible.", title: "The Voice of Doom" }, // One Does Not Simply
  "77045868": { blurb: "Best I can do. Take it or leave.", title: "The Haggler" }, // Pawn Stars Best I Can Do
  "110163934": { blurb: "Awake, annoyed, and imagining things.", title: "The Midnight Overthinker" }, // I Bet He's Thinking About Other Women
  "61520": { blurb: "Not sure if suspicious or just thinking.", title: "The Squinter" }, // Futurama Fry
  "21735": { blurb: "Driving along, silently judging everything.", title: "The Silent Driver" }, // The Rock Driving

  // confused
  "101470": { blurb: "I'm not saying it's aliens, but.", title: "The Conspiracy Host" }, // Ancient Aliens
  "110133729": { blurb: "Pointing at someone who looks like me.", title: "The Mirror" }, // spiderman pointing at spiderman
  "92084495": { blurb: "Connecting everything with red string. Everything.", title: "The Conspiracy Board" }, // Charlie Conspiracy
  "61556": { blurb: "What is this internet thing, exactly?", title: "The Curious Grandma" }, // Grandma Finds The Internet
  "316466202": { blurb: "Looking for answers. Finding monkeys.", title: "The Searcher" }, // where monkey
  "177682295": { blurb: "Wait, you guys are getting paid?", title: "The Late Realizer" }, // You Guys are Getting Paid

  // tired
  "67452763": { blurb: "Watching the fun from the outside.", title: "The Outsider" }, // Squidward window
  "99683372": { blurb: "Sleeps until something real shows up.", title: "The Light Sleeper" }, // Sleeping Shaq
  "371619279": { blurb: "Disappointment, delivered with big blue eyes.", title: "The Sad Genius" }, // Megamind no bitches
  "20007896": { blurb: "Waiting for somebody to do something.", title: "The Waiting Room" }, // c'mon do something

  // angry
  "188390779": { blurb: "Shouting at a cat who couldn't care.", title: "The Table Shouter" }, // Woman Yelling At Cat
  "438680": { blurb: "Enough with that nonsense, kid.", title: "The Interrupter" }, // Batman Slapping Robin
  "216523697": { blurb: "My whole crew hates it. Unanimous.", title: "The Group Chat" }, // All My Homies Hate
  "234202281": { blurb: "The stare-down before the dramatic entrance.", title: "The Intense Stare" }, // AJ Styles & Undertaker
  "3218037": { blurb: "Calm speech, then an absolute meltdown.", title: "The Slow Burn" }, // This Is Where I'd Put My Trophy If I Had One

  // cringe
  "27813981": { blurb: "Smiling through the pain. Professionally.", title: "The Pain Hider" }, // Hide the Pain Harold
  "148909805": { blurb: "Awkward side-eye. Pretending nothing happened.", title: "The Side-Eye Specialist" }, // Monkey Puppet
  "61585": { blurb: "Smiling at the disaster ahead.", title: "The Unlucky Optimist" }, // Bad Luck Brian
  "101956210": { blurb: "Goosebumps from a very sweet whisper.", title: "The Shiver" }, // Whisper and Goosebumps
  "427308417": { blurb: "Zero days since the last disaster.", title: "The Disaster Counter" }, // 0 days without (Lenny, Simpsons)

  // neutral
  "222403160": { blurb: "Politely asking, once again, for support.", title: "The Polite Asker" }, // Bernie I Am Once Again Asking For Your Support
  "224015000": { blurb: "Cold day. Warm request. Same ask.", title: "The Mittens" }, // Bernie Sanders Once Again Asking
  "14371066": { blurb: "Patience you must have, young one.", title: "The Wise Green One" }, // Star Wars Yoda
  "354700819": { blurb: "Two sides, one very quiet bus ride.", title: "The Bus Dilemma" }, // Two guys on a bus
};
