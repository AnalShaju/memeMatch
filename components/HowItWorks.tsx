import type { CSSProperties } from "react";

type Fill = "yellow" | "lavender" | "white";

interface Step {
  title: string;
  body: string;
  fill: Fill;
  /** Desktop tilt in degrees; mobile uses at most 1deg of the same direction. */
  rotate: number;
}

const STEPS: readonly Step[] = [
  {
    title: "Upload a selfie",
    body: "Drop in a photo or take one. It stays on your device.",
    fill: "yellow",
    rotate: -2,
  },
  {
    title: "We read your vibe",
    body: "A face scanner in your browser spots your expression: smug, shocked, judging and more.",
    fill: "lavender",
    rotate: 1.5,
  },
  {
    title: "Meet your meme twin",
    body: "Get your best meme match and a card to share.",
    fill: "white",
    rotate: -1,
  },
];

const FILL: Record<Fill, string> = {
  yellow: "bg-yellow",
  lavender: "bg-lavender",
  white: "bg-white",
};

/** Chunky arrow in a yellow circle, sitting in the gap between two cards (desktop only). */
function Arrow() {
  return (
    <span
      aria-hidden="true"
      className="absolute -right-[58px] top-1/2 hidden h-[52px] w-[52px] -translate-y-1/2 items-center justify-center rounded-full border-[3px] border-ink bg-yellow shadow-[4px_4px_0_#111] md:flex"
    >
      <svg
        viewBox="0 0 24 24"
        width="26"
        height="26"
        fill="none"
        stroke="#111"
        strokeWidth="6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      >
        <path d="M3 12h17M13 5l7 7-7 7" />
      </svg>
    </span>
  );
}

/** Three short strokes fanning out from the heading's top-right. */
function Sparks() {
  const angles = [-82, -48, -14]; // degrees, y axis points down
  const lines = angles.map((deg) => {
    const a = (deg * Math.PI) / 180;
    const [cx, cy] = [6, 40];
    return `M${(cx + 11 * Math.cos(a)).toFixed(1)} ${(cy + 11 * Math.sin(a)).toFixed(1)}L${(cx + 26 * Math.cos(a)).toFixed(1)} ${(cy + 26 * Math.sin(a)).toFixed(1)}`;
  });
  return (
    <svg
      viewBox="0 0 44 44"
      aria-hidden="true"
      className="absolute -right-8 -top-7 h-10 w-10 sm:-right-11 sm:-top-8 sm:h-12 sm:w-12"
      fill="none"
      stroke="#111"
      strokeWidth="4"
      strokeLinecap="round"
    >
      {lines.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export default function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="mb-0 mt-12 scroll-mt-6 sm:my-20">
      <div className="text-center">
        <div className="relative inline-block">
          <h2
            id="how-title"
            className="font-heading"
            style={{ fontSize: "clamp(32px, 6vw, 48px)", lineHeight: 1.1 }}
          >
            How it works
          </h2>
          <Sparks />
        </div>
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

      <ol className="mx-auto mt-12 grid max-w-[1000px] list-none items-stretch gap-5 p-0 sm:mt-14 sm:gap-10 md:grid-cols-3 md:gap-x-16">
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            className={`step-card relative rounded-sm border-[3px] border-ink p-4 sm:p-7 ${FILL[step.fill]}`}
            style={
              {
                "--r": `${step.rotate}deg`,
                "--rm": `${Math.sign(step.rotate) * Math.min(Math.abs(step.rotate), 1)}deg`,
              } as CSSProperties
            }
          >
            <span
              aria-hidden="true"
              className="absolute -left-2 -top-5 flex h-11 w-11 -rotate-6 items-center justify-center border-[3px] border-ink bg-white font-heading text-[24px] leading-none shadow-[5px_5px_0_#111] sm:-left-4 sm:h-14 sm:w-14 sm:text-[28px]"
            >
              {i + 1}
            </span>
            <h3 className="mt-5 font-heading text-[22px] leading-tight sm:text-[26px]">{step.title}</h3>
            <p className="mt-3 text-base font-medium sm:text-[17px]" style={{ lineHeight: 1.45 }}>
              {step.body}
            </p>
            {i < STEPS.length - 1 && <Arrow />}
          </li>
        ))}
      </ol>
    </section>
  );
}
