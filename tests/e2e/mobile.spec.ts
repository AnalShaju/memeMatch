import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";

/**
 * Small-phone guarantees: no sideways scroll, 44px tap targets, 16px text, the main actions on the first
 * screen. Runs the real pages at 320, 360, 390, 430 (portrait phones), 844x390 (a phone held sideways),
 * 768 (a touch tablet) and 1280 (a mouse desktop, for regressions).
 */
const FIXTURES = path.join(__dirname, "..", "fixtures");

const PHONES = [
  { name: "320", width: 320, height: 640 },
  { name: "360", width: 360, height: 740 },
  { name: "390", width: 390, height: 844 },
  { name: "430", width: 430, height: 932 },
  { name: "844x390 landscape", width: 844, height: 390 },
];
const OTHERS = [
  { name: "768 touch tablet", width: 768, height: 1024, touch: true },
  { name: "1280 desktop", width: 1280, height: 800, touch: false },
];

async function open(browser: Browser, s: { width: number; height: number; touch?: boolean }, phone: boolean) {
  const context = await browser.newContext({
    viewport: { width: s.width, height: s.height },
    isMobile: phone,
    hasTouch: phone || !!s.touch,
    deviceScaleFactor: phone ? 2 : 1,
  });
  return { context, page: await context.newPage() };
}

/** Runs inside the page: what is wrong right now. (Self-contained, because it is serialised into the browser.) */
function audit() {
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) !== 0 && !(r.width < 2 && r.height < 2);
  };
  const name = (el: Element) => (el.getAttribute("aria-label") || el.textContent || el.tagName).replace(/\s+/g, " ").trim().slice(0, 40);

  // Sideways overflow, with the page's own clipping switched off so it cannot hide a problem.
  const style = document.createElement("style");
  style.textContent = "html, body, body > div, body > div > div, body > div > div > div { overflow: visible !important; }";
  document.head.append(style);
  const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
  style.remove();

  const taps = [...document.querySelectorAll("a[href], button, [role=button]")]
    .filter(visible)
    .filter((el) => !(el as HTMLButtonElement).disabled)
    .map((el) => ({ n: name(el), w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }))
    .filter((t) => t.h < 43.5 || t.w < 43.5)
    .map((t) => `${t.n} (${Math.round(t.w)}x${Math.round(t.h)})`);

  const small = new Set<string>();
  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el) || el.closest("svg, [data-testid=debug], [data-testid=error-stage], #share-card")) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && (n.textContent ?? "").trim()).length > 0;
    if (own && parseFloat(getComputedStyle(el).fontSize) < 15.9) small.add(`${getComputedStyle(el).fontSize} "${(el.textContent ?? "").trim().slice(0, 30)}"`);
  }
  return { overflow, taps, small: [...small] };
}

for (const s of PHONES) {
  test(`${s.name}: home has no sideways scroll, big tap targets and 16px text`, async ({ browser }) => {
    const { context, page } = await open(browser, s, true);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const a = await page.evaluate(audit);
    expect(a.overflow, "sideways overflow in px").toBe(0);
    expect(a.taps, "tap targets under 44px").toEqual([]);
    expect(a.small, "text under 16px").toEqual([]);
    await context.close();
  });

  test(`${s.name}: result page has no sideways scroll, big tap targets and the card plus buttons on screen`, async ({ browser }) => {
    const { context, page } = await open(browser, s, true);
    await page.goto("/result?demo=1");
    await expect(page.locator("#share-card")).toBeVisible();
    await page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished)));
    const a = await page.evaluate(audit);
    expect(a.overflow, "sideways overflow in px").toBe(0);
    expect(a.taps, "tap targets under 44px").toEqual([]);
    expect(a.small, "text under 16px").toEqual([]);

    // The meme and the Download and Share buttons are visible without scrolling.
    const inView = async (locator: ReturnType<Page["locator"]>) => {
      const b = (await locator.boundingBox())!;
      return { top: b.y, bottom: b.y + b.height };
    };
    for (const locator of [page.locator("#share-card"), page.getByRole("button", { name: "Download card" }), page.getByRole("button", { name: "Share" }), page.getByRole("link", { name: "Get another meme" })]) {
      const b = await inView(locator);
      expect(b.top).toBeGreaterThanOrEqual(0);
      expect(b.bottom, `bottom of an element on a ${s.height}px high screen`).toBeLessThanOrEqual(s.height);
    }
    await context.close();
  });
}

test("phones: viewport meta, no left page border, and the footer wraps at 320px", async ({ browser }) => {
  const { context, page } = await open(browser, PHONES[0], true);
  await page.goto("/");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", "width=device-width, initial-scale=1, viewport-fit=cover");
  const border = await page.locator("div.min-h-dvh").first().evaluate((el) => getComputedStyle(el).borderLeftWidth);
  expect(border).toBe("0px"); // the thick left border is desktop only
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("Meme templates from Imgflip, not affiliated.");
  const box = (await footer.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await context.close();

  const desktop = await open(browser, OTHERS[1], false);
  await desktop.page.goto("/");
  expect(await desktop.page.locator("div.min-h-dvh").first().evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe("14px"); // still there on desktop
  await desktop.context.close();
});

test("390x844: the first screen shows the headline, Take a photo, the drop zone and Find the meme", async ({ browser }) => {
  const { context, page } = await open(browser, PHONES[2], true);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const bottom = async (locator: ReturnType<Page["locator"]>) => {
    const b = (await locator.first().boundingBox())!;
    return b.y + b.height;
  };
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const take = page.getByRole("button", { name: "Take a photo", exact: true });
  await expect(take).toHaveCount(1); // only the phone button exists in the accessibility tree
  expect(await bottom(take)).toBeLessThanOrEqual(844);
  const drop = page.locator("label.dropzone");
  expect(await bottom(drop)).toBeLessThanOrEqual(844);
  expect((await drop.boundingBox())!.height).toBeLessThanOrEqual(151); // compact 150px
  await expect(drop).toContainText("Tap to add your photo");
  expect(await bottom(page.getByRole("button", { name: "Find the meme" }))).toBeLessThanOrEqual(844);
  expect(await bottom(page.getByText("Your photo never leaves your device."))).toBeLessThanOrEqual(844);
  // At most 1.5 screens of scrolling before the footer.
  const scroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(scroll).toBeLessThanOrEqual(1.5 * 844);
  await context.close();
});

test("320x640 (the smallest phone): Take a photo, the drop zone and Find the meme are all on the first screen", async ({ browser }) => {
  const { context, page } = await open(browser, PHONES[0], true);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  for (const locator of [page.getByRole("button", { name: "Take a photo", exact: true }), page.locator("label.dropzone"), page.getByRole("button", { name: "Find the meme" })]) {
    const b = (await locator.first().boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(640);
  }
  await context.close();
});

test("phones: the loading screen fits, with the photo at most 70vw wide", async ({ browser }) => {
  const { context, page } = await open(browser, PHONES[2], true);
  await page.goto("/");
  await page.setInputFiles("input[type=file]:not([capture])", path.join(FIXTURES, "smiling.jpg"));
  await page.getByRole("button", { name: "Find the meme" }).click();
  await page.waitForSelector("[role=status]");
  const photo = (await page.locator("main img[alt='Your photo']").boundingBox())!;
  expect(photo.width).toBeLessThanOrEqual(0.7 * 390 + 1);
  const startOver = (await page.getByRole("link", { name: "Start over" }).boundingBox())!;
  expect(startOver.y + startOver.height).toBeLessThanOrEqual(844);
  expect(startOver.height).toBeGreaterThanOrEqual(43.5);
  const a = await page.evaluate(audit);
  expect(a.overflow).toBe(0);
  await context.close();
});

test("phones: the camera is a full-screen dialog with Capture within reach", async ({ browser }) => {
  for (const s of [PHONES[2], PHONES[4]]) {
    const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, isMobile: true, hasTouch: true, permissions: ["camera"] });
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Take a photo", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.y).toBe(0);
    expect(Math.round(box.width)).toBe(s.width);
    expect(Math.round(box.height)).toBe(s.height); // 100dvh
    const capture = (await page.getByRole("button", { name: "Capture" }).boundingBox())!;
    expect(capture.height).toBeGreaterThanOrEqual(55);
    expect(capture.y + capture.height).toBeLessThanOrEqual(s.height);
    const a = await page.evaluate(audit);
    expect(a.overflow).toBe(0);
    expect(a.taps).toEqual([]);
    await context.close();
  }
});

for (const s of OTHERS) {
  test(`${s.name}: no sideways scroll and (touch) big tap targets`, async ({ browser }) => {
    const { context, page } = await open(browser, s, false);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const a = await page.evaluate(audit);
    expect(a.overflow).toBe(0);
    if (s.touch) expect(a.taps, "tap targets under 44px").toEqual([]);
    await context.close();
  });
}
