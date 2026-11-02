import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

/** The 404 and error pages: the site's own look, one message and a button back home. */
export default function MessagePage({ code, title, children }: { code: string; title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh overflow-x-clip border-ink sm:border-l-[14px]">
      <Nav />
      <main className="mx-auto w-full max-w-[760px] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
        <section className="flex min-h-[60dvh] items-center justify-center py-10">
          <div className="max-w-[460px] rounded-sm border-[3px] border-ink bg-yellow p-6 text-center shadow-[8px_8px_0_#111] sm:p-8">
            <p className="inline-block -rotate-2 rounded-sm border-[3px] border-ink bg-lavender px-3 py-1 font-heading text-lg leading-none shadow-[4px_4px_0_#111]">{code}</p>
            <h1 className="mt-5 font-heading text-3xl leading-tight sm:text-4xl">{title}</h1>
            <p className="mt-3 text-base font-medium">{children}</p>
            <Link href="/" className="btn-brutal mt-6 bg-white text-lg">
              Back to the start
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
