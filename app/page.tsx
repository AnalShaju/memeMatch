import Nav from "@/components/Nav";
import Hero from "@/components/Hero";
import HowItWorks from "@/components/HowItWorks";
import Footer from "@/components/Footer";

export default function Home() {
  return (
    <div className="min-h-screen overflow-x-clip border-l-[10px] border-ink sm:border-l-[14px]">
      <Nav />
      <main className="mx-auto w-full max-w-[1040px] px-4 pb-6">
        <Hero />
        <p className="mt-5 flex items-center justify-center gap-2 text-center text-base font-bold">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#111"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="5" y="11" width="14" height="10" rx="1" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          Your photo never leaves your device.
        </p>
        <HowItWorks />
      </main>
      <Footer />
    </div>
  );
}
