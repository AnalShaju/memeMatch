import type { CSSProperties } from "react";
import type { MemeMatch } from "@/lib/types";
import { toPercent } from "@/lib/titles";

const TILTS = [-1.5, 1, -1] as const;

export default function TopMatches({ matches }: { matches: MemeMatch[] }) {
  return (
    <section aria-labelledby="top3-title" className="mt-16">
      <div className="text-center">
        <h2 id="top3-title" className="font-heading" style={{ fontSize: "clamp(32px, 6vw, 48px)", lineHeight: 1.1 }}>
          Your top 3
        </h2>
        <svg
          viewBox="0 0 180 18"
          width="180"
          height="18"
          fill="none"
          stroke="#FFE500"
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="mx-auto mt-1 block"
        >
          <path d="M8 10C22 3 34 16 50 9s30 7 46 0 30 7 46 0 22 5 30 1" />
        </svg>
      </div>

      <ol className="mt-12 grid list-none gap-9 p-0 md:grid-cols-3 md:gap-6" role="list">
        {matches.map((m, i) => {
          const percent = toPercent(m.score);
          return (
            <li
              key={m.id}
              className={`lift-card relative flex flex-col rounded-sm border-[3px] border-ink p-4 ${i === 0 ? "bg-yellow" : "bg-white"}`}
              style={{ "--r": `${TILTS[i] ?? 0}deg` } as CSSProperties}
            >
              <span
                aria-hidden="true"
                className="absolute -left-3 -top-4 z-10 flex h-11 w-11 -rotate-6 items-center justify-center border-[3px] border-ink bg-white font-heading text-2xl leading-none shadow-[4px_4px_0_#111]"
              >
                {i + 1}
              </span>
              <div className="relative h-40 border-[3px] border-ink bg-lavender">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.src} alt={m.name} className="absolute inset-0 h-full w-full object-contain p-2" />
              </div>
              <h3 className="mt-4 font-heading text-lg leading-tight">{m.name}</h3>
              <p className="mt-1 font-heading text-3xl leading-none">{percent}%</p>
              <div className="bar-track mt-3 bg-white" aria-hidden="true">
                <div className="bar-fill" style={{ width: `${percent}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
