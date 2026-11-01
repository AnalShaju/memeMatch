import type { MemeMatch } from "@/lib/types";

interface AlsoMatchedProps {
  matches: MemeMatch[];
  /** Clicking one swaps it into the hero card. */
  onPick: (id: string) => void;
}

/** A quiet row of the other matches as small stickers. No scores, ranks or bars. */
export default function AlsoMatched({ matches, onPick }: AlsoMatchedProps) {
  if (matches.length === 0) return null;
  return (
    <section aria-labelledby="also-title" className="mt-[60px] text-center">
      <h2 id="also-title" className="font-heading text-xl leading-tight">
        Also matched
      </h2>
      <ul className="mt-5 flex list-none justify-center gap-8 p-0">
        {matches.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => onPick(m.id)}
              className="group flex w-[110px] cursor-pointer flex-col items-center gap-2 rounded-sm bg-transparent p-1"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={m.src}
                alt=""
                className="h-[90px] w-[90px] object-contain transition-transform duration-150 group-hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0"
                style={{ filter: "drop-shadow(3px 3px 0 #111)" }}
              />
              <span className="text-sm font-bold leading-tight group-hover:underline">{m.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
