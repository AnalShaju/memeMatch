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
    // Side and top padding grow around a notch (viewport-fit=cover + env(safe-area-inset-*)); 16px otherwise.
    <header className="mx-auto flex w-full max-w-[1040px] items-center justify-between gap-3 pb-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(1rem,env(safe-area-inset-top))] sm:pb-5 sm:pt-[max(1.25rem,env(safe-area-inset-top))]">
      <Link
        href="/"
        className="inline-flex -rotate-2 items-center rounded-sm border-[3px] border-ink bg-yellow px-2 py-1.5 font-heading text-base leading-none shadow-[5px_5px_0_#111] max-sm:min-h-11 pointer-coarse:min-h-11 sm:px-3 sm:text-xl"
      >
        MemeMatch
      </Link>
      <nav aria-label="Main" className="flex items-center gap-2 sm:gap-4">
        {/* "/#..." so the links also work from /result */}
        <Link href="/#how-it-works" className="nav-link hidden sm:inline-flex sm:items-center">
          How it Works
        </Link>
        <Link
          href="/#upload"
          className="btn-brutal min-h-11 gap-1.5 whitespace-nowrap rounded-full bg-yellow px-3 text-base max-[399px]:hidden sm:gap-2 sm:px-5"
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
