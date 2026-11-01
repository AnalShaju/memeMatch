import Nav from "@/components/Nav";
import Hero from "@/components/Hero";
import HowItWorks from "@/components/HowItWorks";
import Footer from "@/components/Footer";

export default function Home() {
  return (
    <div className="min-h-dvh overflow-x-clip border-ink sm:border-l-[14px]">
      <Nav />
      <main className="mx-auto w-full max-w-[1040px] pb-0 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pb-6">
        <Hero />
        <HowItWorks />
      </main>
      <Footer />
    </div>
  );
}
