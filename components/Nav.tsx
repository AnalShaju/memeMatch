import Link from "next/link";

const boltProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export default function Nav() {
  return (
    <header className="mx-auto flex w-full max-w-[1040px] items-center justify-between gap-3 px-4 py-4 sm:py-5">
      <Link
        href="/"
        className="-rotate-2 rounded-sm border-[3px] border-ink bg-yellow px-2 py-1.5 font-heading text-sm leading-none shadow-[5px_5px_0_#111] sm:px-3 sm:text-xl"
      >
        MemeMatch
      </Link>
      <nav aria-label="Main" className="flex items-center gap-2 sm:gap-4">
        {/* "/#..." so the links also work from /result */}
        <Link href="/#how-it-works" className="nav-link hidden sm:inline-block">
          How it Works
        </Link>
        <Link
          href="/#upload"
          className="btn-brutal min-h-11 gap-1.5 whitespace-nowrap rounded-full bg-yellow px-2.5 text-[12px] sm:gap-2 sm:px-5 sm:text-base"
        >
          <svg
            {...boltProps}
            className="size-4 shrink-0 max-[349px]:hidden sm:size-[18px]"
          >
            <path d="M13 2L4 14h7l-1 8 9-12h-7z" />
          </svg>
          Find the meme
        </Link>
      </nav>
    </header>
  );
}
