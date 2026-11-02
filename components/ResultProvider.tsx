"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ModelLoadError, NoFaceError } from "@/lib/face";
import { subscribeClipDownload } from "@/lib/clip";
import { findMatch } from "@/lib/match";
import { MemesLoadError } from "@/lib/memes";
import { currentStage, stageOf } from "@/lib/stages";
import type { Stage } from "@/lib/stages";
import type { MatchResult } from "@/lib/types";

/**
 * The whole flow in one state machine, held in memory only (never localStorage,
 * sessionStorage, cookies, the URL or any server):
 *
 *   idle -> photo-ready -> analyzing -> matching -> done
 *                                   \-> error (typed)
 */
export type FlowStatus = "idle" | "photo-ready" | "analyzing" | "matching" | "done" | "error";
export type FlowErrorKind = "no-face" | "model" | "memes" | "other";

/** The loading screen / error state must never hang: give up after this long. */
export const MATCH_TIMEOUT_MS = 20_000;

interface FlowState {
  status: FlowStatus;
  /** Object URL of the user's photo (or a data URL for demo data). */
  photoUrl: string | null;
  result: MatchResult | null;
  error: FlowErrorKind | null;
  /** Which pipeline stage failed ("loading model", "reading face", "loading memes", "picking"), for the error box. */
  errorStage: Stage | null;
}

interface FlowContextValue extends FlowState {
  /** Home: a photo was taken, uploaded or dropped. Takes ownership of the object URL and revokes it later. */
  setPhoto: (url: string) => void;
  /** Result page: starts the analysis (only acts when status is "photo-ready", so it is safe to call twice). */
  run: () => void;
  /** Start over: revokes the object URL and goes back to "idle". */
  reset: () => void;
}

const IDLE: FlowState = { status: "idle", photoUrl: null, result: null, error: null, errorStage: null };

const FlowContext = createContext<FlowContextValue | null>(null);

function revoke(url: string | null): void {
  if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
}

function errorKind(err: unknown): FlowErrorKind {
  if (err instanceof NoFaceError) return "no-face";
  if (err instanceof ModelLoadError) return "model";
  if (err instanceof MemesLoadError) return "memes";
  return "other";
}

export function ResultProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<FlowState>(IDLE);
  // Mirror of the state that updates synchronously, so double calls (React strict mode) are caught.
  const current = useRef<FlowState>(IDLE);
  const runId = useRef(0);

  const commit = useCallback((next: FlowState) => {
    current.current = next;
    setState(next);
  }, []);

  const setPhoto = useCallback(
    (url: string) => {
      runId.current++; // any analysis still running belongs to an older photo
      if (current.current.photoUrl !== url) revoke(current.current.photoUrl);
      commit({ status: "photo-ready", photoUrl: url, result: null, error: null, errorStage: null });
    },
    [commit],
  );

  const reset = useCallback(() => {
    runId.current++;
    revoke(current.current.photoUrl);
    commit(IDLE);
  }, [commit]);

  const run = useCallback(() => {
    const start = current.current;
    if (start.status !== "photo-ready" || !start.photoUrl) return;
    const { photoUrl } = start;
    const id = ++runId.current;
    commit({ ...start, status: "analyzing" });

    // Only the run that is still current and still in flight may change the state.
    const live = () =>
      runId.current === id && (current.current.status === "analyzing" || current.current.status === "matching");

    // Give up after MATCH_TIMEOUT_MS without a sign of life. A first-visit model download that is still making
    // progress counts as one, so a slow connection is not cut off while the bar is moving.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopTimeout = () => {};
    const timeout = new Promise<never>((_, reject) => {
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => reject(new Error("The match took too long.")), MATCH_TIMEOUT_MS);
      };
      arm();
      const unsubscribe = subscribeClipDownload(arm);
      stopTimeout = () => {
        unsubscribe();
        clearTimeout(timer);
      };
    });

    Promise.race([
      findMatch(photoUrl, (stage) => live() && commit({ ...current.current, status: stage })),
      timeout,
    ])
      .then(
        (result) => {
          if (!live()) return;
          commit({ status: "done", photoUrl, result, error: null, errorStage: null });
        },
        (err) => {
          console.error("[MemeMatch] match failed", err);
          if (live()) {
            // A timeout has no stage of its own: name the one that was running when it fired.
            commit({ status: "error", photoUrl, result: null, error: errorKind(err), errorStage: stageOf(err) ?? currentStage() });
          }
        },
      )
      .finally(() => stopTimeout());
  }, [commit]);

  const value = useMemo(() => ({ ...state, setPhoto, run, reset }), [state, setPhoto, run, reset]);
  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

export function useFlow(): FlowContextValue {
  const ctx = useContext(FlowContext);
  if (!ctx) throw new Error("useFlow must be used inside <ResultProvider>");
  return ctx;
}
