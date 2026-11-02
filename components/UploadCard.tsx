"use client";

import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent, ReactNode } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import CameraCapture from "@/components/CameraCapture";
import { useFlow } from "@/components/ResultProvider";
import { preloadClip } from "@/lib/clip";
import { preloadFaceLandmarker } from "@/lib/face";

const MAX_BYTES = 8 * 1024 * 1024;

function validate(file: File): string | null {
  if (!file.type.startsWith("image/")) {
    return "That doesn't look like an image. Try a JPG or PNG.";
  }
  if (file.size > MAX_BYTES) {
    return "That photo is over 8 MB. Try a smaller one.";
  }
  return null;
}

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

interface UploadCardProps {
  /** Decorative sticker grid columns (sm+) and the mobile row, rendered server-side. */
  left?: ReactNode;
  right?: ReactNode;
  row?: ReactNode;
}

export default function UploadCard({ left, right, row }: UploadCardProps) {
  const router = useRouter();
  const { photoUrl, setPhoto } = useFlow();
  const pickerRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  // One handler for file picker, drag and drop, and camera capture.
  function handleFile(candidate: File | undefined) {
    if (!candidate) return;
    const problem = validate(candidate);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    // The provider owns the object URL (memory only) and revokes it when it is replaced or cleared.
    setPhoto(URL.createObjectURL(candidate));
    preloadFaceLandmarker(); // start loading the face scanner and CLIP while the user decides
    preloadClip();
  }

  function onInputChange(e: ChangeEvent<HTMLInputElement>) {
    handleFile(e.target.files?.[0]);
    e.target.value = ""; // allow re-picking the same file
  }

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files[0]);
  }

  // Live camera when the browser allows it; otherwise the phone's own camera via <input capture>.
  function openCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      cameraRef.current?.click();
      return;
    }
    setCameraOpen(true);
  }

  function findMyMemeTwin() {
    // No photo yet: the button opens the file picker instead.
    if (!photoUrl) {
      pickerRef.current?.click();
      return;
    }
    setPhoto(photoUrl); // re-arms the flow if the user comes back to the same photo
    // Forward ?debug=1 so /?debug=1 leads to the analysis debug box on /result.
    const debug = new URLSearchParams(window.location.search).get("debug") === "1";
    router.push(debug ? "/result?debug=1" : "/result");
  }

  return (
    <div id="upload" className="mt-5 w-full scroll-mt-4 max-[359px]:mt-4 sm:mt-8">
      {/* Phones: the main action comes first, big and yellow. (Larger screens keep the white button below the drop zone.) */}
      <button
        type="button"
        onClick={openCamera}
        className="btn-brutal mx-auto flex w-full bg-yellow text-xl sm:hidden"
      >
        <svg {...iconProps} width={26} height={26}>
          <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
        Take a photo
      </button>

      {/* Phones only: "or" divider between taking a photo and tapping the zone to add one. */}
      <div aria-hidden="true" className="mt-3 flex items-center gap-3 font-heading text-lg leading-none max-[359px]:mt-1.5 max-[359px]:text-base sm:hidden">
        <span className="h-[3px] flex-1 bg-ink" />
        or
        <span className="h-[3px] flex-1 bg-ink" />
      </div>

      {/*
        Stage: on sm+ a 3-column grid (stickers | drop zone | stickers). The centre
        column is clamped to 320-480px and the side columns share the rest, so each
        sticker has its own cell. Drop zone is z-10, stickers z-20. Below sm the zone
        comes first and the stickers follow in one row.
      */}
      <div
        id="examples"
        className="mx-auto mt-3 max-[359px]:mt-2 grid w-full max-w-[1040px] scroll-mt-4 sm:mt-0 sm:px-6 lg:px-0 [--d:clamp(120px,20vw,160px)] sm:grid-cols-[1fr_clamp(320px,calc(100%_-_340px),480px)_1fr] sm:items-center"
      >
        {left}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          data-dragging={dragging}
          className="dropzone relative z-10 flex data-[dragging=true]:border-[4px] min-h-[150px] max-[359px]:min-h-[128px] w-full min-w-0 cursor-pointer flex-col items-center justify-center rounded-sm border-[3px] border-dashed border-ink p-3 text-center sm:p-4 has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-[3px] has-[:focus-visible]:outline-ink sm:min-h-[260px]"
        >
          <input
            ref={pickerRef}
            type="file"
            accept="image/*"
            onChange={onInputChange}
            className="sr-only"
          />
          {photoUrl ? (
            <div className="relative h-[126px] w-full sm:h-[230px]">
              <Image
                src={photoUrl}
                alt="Your chosen photo preview"
                fill
                unoptimized
                className="object-contain"
              />
            </div>
          ) : (
            <span className="flex flex-col items-center">
              <svg {...iconProps} width={64} height={64} strokeWidth={2.2} className="size-10 sm:size-16">
                <path d="M12 17V4M6.5 9.5L12 4l5.5 5.5" />
                <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
              </svg>
              <span className="mt-2 font-heading text-xl leading-tight sm:text-2xl">
                {/* Touch screens and phones: "Tap". Mouse screens: the drag-and-drop wording. */}
                <span className="hidden max-sm:inline pointer-coarse:inline">Tap to add your photo</span>
                <span className="max-sm:hidden pointer-coarse:hidden">Drop your photo here</span>
              </span>
              <span className="mt-1 text-sm font-bold max-sm:hidden pointer-coarse:hidden">or click to upload</span>
            </span>
          )}
        </label>
        {right}
      </div>

      {error && (
        <p
          role="alert"
          className="mx-auto mt-5 max-w-md rounded-sm border-[3px] border-ink bg-yellow px-3 py-2 text-center text-base font-bold sm:text-sm"
        >
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-4 max-sm:mt-0">
        {photoUrl && (
          <button
            type="button"
            onClick={() => pickerRef.current?.click()}
            className="btn-brutal btn-secondary bg-white px-5 max-sm:mt-4"
          >
            Choose another
          </button>
        )}
        <button
          type="button"
          onClick={openCamera}
          className="btn-brutal btn-secondary bg-white px-5 max-sm:hidden"
        >
          <svg {...iconProps} width={22} height={22}>
            <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          Take a photo
        </button>
      </div>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="user"
        onChange={onInputChange}
        className="sr-only"
        tabIndex={-1}
        aria-label="Take a photo with your camera"
      />

      {cameraOpen && (
        <CameraCapture
          onUse={handleFile}
          onClose={() => setCameraOpen(false)}
          onUpload={() => pickerRef.current?.click()}
        />
      )}

      <button
        type="button"
        onClick={findMyMemeTwin}
        className="btn-brutal mx-auto mt-4 flex w-full max-w-[640px] bg-yellow text-xl max-[359px]:mt-3 sm:mt-5 sm:text-2xl"
      >
        Find the meme
        <svg {...iconProps} width={26} height={26} strokeWidth={3}>
          <path d="M4 12h15M13 6l6 6-6 6" />
        </svg>
      </button>

      <p className="mt-4 flex items-center justify-center gap-2 text-center text-base font-bold sm:mt-5">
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

      {/* Phones: the small sticker row sits below the main actions, so it never pushes them off the first screen. */}
      {row}
    </div>
  );
}
