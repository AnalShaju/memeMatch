import { expect, test } from "@playwright/test";
import embeddings from "../../public/models/meme-embeddings.json";
import madeWith from "../../public/models/meme-embeddings.model.json";
import { CLIP } from "../../lib/clipConfig";
import { embeddingHash, pickMeme, rankMemes, TIE_MARGIN } from "../../lib/rank";
import type { Meme } from "../../lib/memes";

/** The ranking on its own (no browser, no model): pure functions on the real saved fingerprints and on made-up ones. */
const MEMES = embeddings as unknown as Meme[];

const unit = (v: number[]) => {
  const len = Math.hypot(...v);
  return v.map((x) => x / len);
};
/** A made-up meme whose fingerprint is `v` (padded to 4 numbers for readability). */
const meme = (id: string, v: number[], extra: Partial<Meme> = {}): Meme => ({ id, name: `Meme ${id}`, url: `https://i.imgflip.com/${id}.jpg`, faceFound: true, embedding: unit(v), ...extra });

test("the saved fingerprints were made by the model the app uses (lib/clipConfig.ts)", () => {
  expect(madeWith).toEqual({ model: CLIP.model, revision: CLIP.revision, dtype: CLIP.dtype, size: CLIP.size, dim: CLIP.dim });
});

test("the saved fingerprints are 512 numbers of length 1, rounded to 4 decimals", () => {
  expect(MEMES.length).toBeGreaterThanOrEqual(20);
  for (const m of MEMES) {
    expect(m.url, m.name).toMatch(/^https:\/\/i\.imgflip\.com\//);
    expect(m.embedding, m.name).toHaveLength(CLIP.dim);
    expect(Math.hypot(...m.embedding), m.name).toBeCloseTo(1, 2);
    expect(m.embedding.every((x) => Math.abs(x * 1e4 - Math.round(x * 1e4)) < 1e-6)).toBe(true);
  }
});

test("a meme's own fingerprint finds that meme, every time", () => {
  for (const m of MEMES) {
    const pick = pickMeme(m.embedding, MEMES)!;
    expect(pick.winner.meme.id, m.name).toBe(m.id);
    expect(pick.winner.similarity).toBeGreaterThan(0.99);
    expect(pick.top.length).toBeGreaterThanOrEqual(5);
    expect(pick.top).toContain(pick.winner);
  }
});

test("the winner is the highest final score, and the same input always gives the same winner", () => {
  const user = unit(Array.from({ length: 512 }, (_, i) => Math.sin(i * 1.7) + 0.3));
  const first = pickMeme(user, MEMES)!;
  const ranked = rankMemes(user, MEMES);
  expect(first.winner.final).toBeGreaterThanOrEqual(ranked[0].final - TIE_MARGIN);
  for (let i = 0; i < 25; i++) expect(pickMeme(user, MEMES)!.winner.meme.id).toBe(first.winner.meme.id);
  expect(pickMeme(user, [...MEMES].reverse())!.winner.meme.id).toBe(first.winner.meme.id); // list order does not matter
});

test("memes without a usable fingerprint are ignored", () => {
  const user = unit([1, 0, 0, 0]);
  const memes = [meme("1", [1, 0, 0, 0]), { ...meme("2", [1, 0, 0, 0]), embedding: [] }, { ...meme("3", [1, 0, 0, 0]), embedding: undefined as unknown as number[] }];
  const ranked = rankMemes(user, memes);
  expect(ranked.map((r) => r.meme.id)).toEqual(["1"]);
  expect(pickMeme(user, [{ ...memes[1] }])).toBeNull();
});

test("without a funny value, final = similarity; with one, final = 0.85 * similarity + 0.15 * funny/10", () => {
  const user = unit([1, 0.2, 0, 0]);
  const plain = rankMemes(user, [meme("1", [1, 0, 0, 0])])[0];
  expect(plain.funny).toBeNull();
  expect(plain.final).toBeCloseTo(plain.similarity, 10);

  const funny = rankMemes(user, [meme("1", [1, 0, 0, 0], { funny: 8 })])[0];
  expect(funny.funny).toBeCloseTo(0.8, 10);
  expect(funny.final).toBeCloseTo(0.85 * funny.similarity + 0.15 * 0.8, 10);
  // Out-of-range values are clamped to 0..1.
  expect(rankMemes(user, [meme("1", [1, 0, 0, 0], { funny: 99 })])[0].funny).toBe(1);
  expect(rankMemes(user, [meme("1", [1, 0, 0, 0], { funny: -3 })])[0].funny).toBe(0);
});

test("a very funny meme can beat a slightly closer one, but not a much closer one", () => {
  const user = unit([1, 0, 0, 0]);
  const close = meme("close", [1, 0.484, 0, 0]); // similarity ~0.900, no funny value: final = 0.900
  const nearButFunny = meme("funny", [1, 0.54, 0, 0], { funny: 10 }); // similarity ~0.886: final = 0.85 * 0.886 + 0.15 = 0.903
  const farButFunny = meme("far", [1, 3, 0, 0], { funny: 10 }); // similarity ~0.32: final ~0.42
  expect(pickMeme(user, [close, nearButFunny])!.winner.meme.id).toBe("funny");
  expect(pickMeme(user, [close, farButFunny])!.winner.meme.id).toBe("close");
});

test("a near-tie is broken by the user's fingerprint, not by chance and not by list order", () => {
  const twins = [meme("1", [1, 0, 0, 0]), meme("2", [1, 0, 0, 0]), meme("3", [1, 0, 0, 0]), meme("4", [1, 0, 0, 0])]; // all exactly tied
  const winners = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const user = unit([1, ((i * 7) % 13) / 13, ((i * 3) % 11) / 11, i / 60]); // 60 different users
    const pick = pickMeme(user, twins)!;
    expect(pick.tied).toHaveLength(4);
    winners.add(pick.winner.meme.id);
    expect(pickMeme(user, twins)!.winner.meme.id).toBe(pick.winner.meme.id);
    expect(pickMeme(user, [...twins].reverse())!.winner.meme.id).toBe(pick.winner.meme.id);
  }
  expect(winners.size).toBeGreaterThan(1);
});

test("memes more than 0.005 below the top are never picked, even in a tie", () => {
  const user = unit([1, 0, 0, 0]);
  const memes = [meme("1", [1, 0, 0, 0]), meme("2", [1, 0.05, 0, 0]), meme("3", [1, 0.5, 0, 0])]; // 1.0, ~0.9988 (tied), ~0.894
  for (let i = 0; i < 40; i++) {
    const pick = pickMeme(user, memes)!;
    expect(pick.tied.map((r) => r.meme.id).sort()).toEqual(["1", "2"]);
    expect(pick.winner.meme.id).not.toBe("3");
  }
});

test("the hash depends on the fingerprint, rounded to 0.01", () => {
  const v = unit(Array.from({ length: 64 }, (_, i) => Math.cos(i)));
  expect(embeddingHash(v)).toBe(embeddingHash(v.map((x) => x + 0.0001)));
  expect(embeddingHash(v)).not.toBe(embeddingHash(v.map((x) => -x)));
});
