/*
 * Site-specific values come from the environment (see .env.example). Nothing here is invented: when a value is
 * missing it is empty, the page leaves that part out, and next.config.ts prints a warning at build time.
 */
const clean = (v: string | undefined): string => (v ?? "").trim();

/** Where people send takedown requests (shown in the footer). */
export const CONTACT_EMAIL = clean(process.env.NEXT_PUBLIC_CONTACT_EMAIL);

/** The public address of the site, e.g. https://memematch.example (used for metadata and the card footer). */
export const SITE_URL = clean(process.env.NEXT_PUBLIC_SITE_URL).replace(/\/+$/, "");

/** The domain shown on the share card, taken from SITE_URL ("" when it is not set or not a URL). */
export const SITE_HOST = (() => {
  try {
    return SITE_URL ? new URL(SITE_URL).host : "";
  } catch {
    return "";
  }
})();
