import { CONTACT_EMAIL } from "@/lib/site";

export default function Footer() {
  return (
    // 32px above the text on phones (16px text, so it is readable), and room for the home bar / notch sides.
    <footer className="mx-auto w-full max-w-[1280px] pb-[max(2rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-8 text-center text-base font-medium sm:pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:pl-[max(2rem,env(safe-area-inset-left))] sm:pr-[max(2rem,env(safe-area-inset-right))] sm:pt-10 sm:text-sm short-landscape:text-base">
      <p className="text-balance break-words">
        Meme templates from Imgflip, not affiliated.
        {CONTACT_EMAIL && (
          <>
            {" "}
            Want one removed? Email{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold underline">
              {CONTACT_EMAIL}
            </a>
            .
          </>
        )}
      </p>
    </footer>
  );
}
