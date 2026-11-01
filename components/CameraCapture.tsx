"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { createPortal } from "react-dom";

/*
 * Live camera capture in a full-screen modal. The stream and the captured photo live
 * only in this tab's memory: nothing is uploaded, stored or sent anywhere. Every track
 * is stopped on cancel, capture, close, unmount and when the tab is hidden.
 */

type Facing = "user" | "environment";
type Phase = "starting" | "live" | "captured" | "error";
type ErrorKind = "denied" | "none" | "busy";

const ERROR_COPY: Record<ErrorKind, string> = {
  denied:
    "Camera access was blocked. Allow it in your browser settings, or upload a photo instead.",
  none: "No camera found. Upload a photo instead.",
  busy: "Your camera is busy in another app. Close it and try again.",
};

function classifyError(err: unknown): ErrorKind {
  const name =
    err instanceof DOMException || err instanceof Error ? err.name : "";
  if (
    name === "NotAllowedError" ||
    name === "SecurityError" ||
    name === "PermissionDeniedError"
  )
    return "denied";
  if (
    name === "NotReadableError" ||
    name === "TrackStartError" ||
    name === "AbortError"
  )
    return "busy";
  return "none"; // NotFoundError, OverconstrainedError and anything unexpected
}

const iconProps = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

interface CameraCaptureProps {
  /** Same handler as upload and drag and drop. The modal closes itself after calling it. */
  onUse: (file: File) => void;
  onClose: () => void;
  /** Open the normal file picker ("Upload a photo" in the error states). */
  onUpload: () => void;
}

export default function CameraCapture({
  onUse,
  onClose,
  onUpload,
}: CameraCaptureProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startId = useRef(0); // bumped to cancel an in-flight getUserMedia
  const phaseRef = useRef<Phase>("starting");
  const facingRef = useRef<Facing>("user");

  const [phase, setPhaseState] = useState<Phase>("starting");
  const [facing, setFacing] = useState<Facing>("user");
  const [error, setError] = useState<ErrorKind | null>(null);
  const [multiple, setMultiple] = useState(false);
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  /** Cancels any getUserMedia call that is still waiting for the browser. */
  const cancelPending = useCallback(() => {
    startId.current++;
  }, []);

  /** Opens the camera. Callers set the "starting" phase first (it is the initial state on mount). */
  const start = useCallback(
    async (wanted: Facing) => {
      stopStream();
      const id = ++startId.current;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: wanted,
            width: { ideal: 1280 },
            height: { ideal: 1280 },
          },
          audio: false,
        });
        if (id !== startId.current) {
          // Closed, hidden or restarted while the browser was asking: do not leave the camera on.
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setPhase("live");
        const devices = await navigator.mediaDevices
          .enumerateDevices()
          .catch(() => []);
        if (id === startId.current)
          setMultiple(
            devices.filter((d) => d.kind === "videoinput").length > 1,
          );
      } catch (err) {
        if (id !== startId.current) return;
        setError(classifyError(err));
        setPhase("error");
      }
    },
    [setPhase, stopStream],
  );

  const restart = useCallback(
    (wanted: Facing) => {
      setPhase("starting");
      setError(null);
      void start(wanted);
    },
    [setPhase, start],
  );

  // Open the camera on mount; always release it on unmount.
  useEffect(() => {
    // State is only set after the browser answers (an external system), never synchronously here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start("user");
    return () => {
      cancelPending();
      stopStream();
    };
  }, [start, stopStream, cancelPending]);

  // Camera light off when the tab is hidden; resume when it comes back.
  useEffect(() => {
    function onVisibility() {
      if (document.hidden) {
        cancelPending();
        stopStream();
      } else if (
        phaseRef.current === "live" ||
        phaseRef.current === "starting"
      ) {
        restart(facingRef.current);
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [restart, stopStream, cancelPending]);

  // The captured still is an object URL: revoke it when replaced (Retake) or on unmount.
  useEffect(() => {
    if (!shot) return;
    return () => URL.revokeObjectURL(shot.url);
  }, [shot]);

  // Modal behaviour: lock page scroll, give focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, []);

  // Keep focus inside the dialog when buttons are swapped (Capture -> Use this photo, etc.).
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("[data-primary]")?.focus();
  }, [phase]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const focusable = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled])",
      ) ?? [],
    );
    if (focusable.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialogRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    // Real frame size, drawn straight from the video: the CSS mirror is not applied, so the photo is not flipped.
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    stopStream(); // camera light off right away
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("none");
          setPhase("error");
          return;
        }
        setShot({
          file: new File([blob], "memematch-photo.jpg", { type: "image/jpeg" }),
          url: URL.createObjectURL(blob),
        });
        setPhase("captured");
      },
      "image/jpeg",
      0.92,
    );
  }

  function retake() {
    setShot(null);
    restart(facing);
  }

  function switchCamera() {
    const next: Facing = facing === "user" ? "environment" : "user";
    facingRef.current = next;
    setFacing(next);
    restart(next);
  }

  const showFrame = phase !== "error";

  return createPortal(
    // Full-screen (100dvh) on phones; a centred card from 640px up. The padding keeps everything clear of a notch and the home bar.
    <div className="fixed inset-0 z-50 flex h-dvh items-stretch justify-center overflow-y-auto bg-cream sm:items-center sm:p-6 short-landscape:items-stretch short-landscape:p-0">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Take a photo"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="camera-panel flex min-h-dvh w-full flex-col bg-cream pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(1rem,env(safe-area-inset-top))] outline-none sm:my-auto sm:min-h-0 sm:max-w-[520px] sm:rounded-sm sm:border-4 sm:border-ink sm:p-6 sm:shadow-[10px_10px_0_#111]"
      >
        {showFrame && (
          <div className="camera-frame relative mx-auto aspect-square w-full overflow-hidden border-[3px] border-ink bg-ink shadow-[10px_10px_0_#111] sm:w-[min(100%,420px,max(220px,calc(100dvh_-_360px)))]">
            {/* Live preview, mirrored like a mirror (front camera only). The captured file is never mirrored. */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`absolute inset-0 h-full w-full object-cover ${phase === "live" ? "" : "invisible"}`}
              style={{
                transform: facing === "user" ? "scaleX(-1)" : undefined,
              }}
            />
            {phase === "captured" && shot && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={shot.url}
                alt="Your photo"
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            {phase === "live" && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 h-[74%] w-[56%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-dashed border-white/60"
              />
            )}
            {phase === "starting" && (
              <div
                aria-hidden="true"
                className="skeleton absolute inset-0 opacity-90"
              />
            )}
          </div>
        )}

        {(phase === "live" || phase === "starting") && (
          <p className="mt-5 text-center text-base font-bold sm:mt-6 sm:text-sm short-landscape:text-base">
            Face the light, look at the camera.
          </p>
        )}

        {/* Errors are announced here. */}
        <div role="status" aria-live="polite">
          {error && (
            <p className="rounded-sm border-[3px] border-ink bg-yellow px-4 py-3 text-center text-base font-bold">
              {ERROR_COPY[error]}
            </p>
          )}
        </div>

        <div className="camera-controls mt-auto flex flex-col gap-4 pt-6 sm:mt-6 sm:pt-0">
          {phase === "captured" ? (
            <>
              <button
                type="button"
                data-primary
                onClick={() => shot && (onUse(shot.file), onClose())}
                className="btn-brutal w-full bg-yellow text-xl"
              >
                Use this photo
              </button>
              <button
                type="button"
                onClick={retake}
                className="btn-brutal btn-secondary w-full bg-white"
              >
                Retake
              </button>
            </>
          ) : phase === "error" ? (
            <>
              {(error === "denied" || error === "none") && (
                <button
                  type="button"
                  data-primary
                  onClick={() => {
                    onClose();
                    onUpload();
                  }}
                  className="btn-brutal w-full bg-yellow text-xl"
                >
                  Upload a photo
                </button>
              )}
              <button
                type="button"
                data-primary={error === "busy" ? "" : undefined}
                onClick={onClose}
                className="btn-brutal btn-secondary w-full bg-white"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-primary
                disabled={phase !== "live"}
                onClick={capture}
                className="btn-brutal w-full bg-yellow text-xl sm:min-h-16 sm:text-2xl"
              >
                <svg {...iconProps} width={26} height={26}>
                  <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
                  <circle cx="12" cy="13" r="3.5" />
                </svg>
                Capture
              </button>
              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-brutal btn-secondary flex-1 bg-white"
                >
                  Cancel
                </button>
                {multiple && (
                  <button
                    type="button"
                    onClick={switchCamera}
                    className="btn-brutal btn-secondary flex-1 bg-white"
                  >
                    <svg {...iconProps} width={20} height={20}>
                      <path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2" />
                      <path d="M20 4v4h-4M4 20v-4h4" />
                    </svg>
                    Switch camera
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
