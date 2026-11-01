/**
 * The matching pipeline in named stages, so a failure says WHERE it happened (and the real error
 * goes to the console), not just that something went wrong.
 */
export type Stage = "loading model" | "reading face" | "loading memes" | "picking";

let current: Stage | null = null;

/** The stage that was running most recently (used to name the stage when the 20-second timeout fires). */
export function currentStage(): Stage | null {
  return current;
}

function describe(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause instanceof Error ? ` (cause: ${err.cause.name}: ${err.cause.message})` : err.cause ? ` (cause: ${String(err.cause)})` : "";
  return `${err.name}: ${err.message}${cause}`;
}

/** Runs one stage. On failure: console.error with the stage name and the real message, tag the error with the stage, rethrow. */
export async function withStage<T>(stage: Stage, run: () => Promise<T> | T): Promise<T> {
  current = stage;
  try {
    return await run();
  } catch (err) {
    console.error(`[MemeMatch] stage "${stage}" failed: ${describe(err)}`);
    // Tag the original error object so `instanceof NoFaceError` etc. keep working.
    if (err && typeof err === "object" && !("stage" in err)) {
      try {
        (err as { stage?: Stage }).stage = stage;
      } catch {
        // frozen error object: the console line above still has the stage
      }
    }
    throw err;
  }
}

export function stageOf(err: unknown): Stage | null {
  if (!err || typeof err !== "object") return null;
  return (err as { stage?: Stage }).stage ?? null;
}
