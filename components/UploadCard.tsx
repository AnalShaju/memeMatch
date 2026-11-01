"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, ReactNode } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { usePhoto } from "@/components/ResultProvider";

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
  const { setPhotoUrl } = usePhoto();
  const pickerRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // Revoke the object URL whenever it is replaced, cleared, or the card unmounts.
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // One handler for file picker, drag and drop, and camera capture.
  function handleFile(candidate: File | undefined) {
    if (!candidate) return;
    const problem = validate(candidate);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setFile(candidate);
    setPreviewUrl(URL.createObjectURL(candidate));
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

  function findMyMemeTwin() {
    // No photo yet: the button opens the file picker instead.
    if (!file) {
      pickerRef.current?.click();
      return;
    }
    // This card revokes its own preview URL when it unmounts, so hand /result a
    // fresh one (the provider owns and revokes it). The photo stays in memory only.
    setPhotoUrl(URL.createObjectURL(file));
    router.push("/result");
  }

  return (
    <div id="upload" className="mt-8 w-full scroll-mt-4">
      {/*
        Stage: on sm+ a 3-column grid (stickers | drop zone | stickers). The centre
        column is clamped to 320-480px and the side columns share the rest, so each
        sticker has its own cell. Drop zone is z-10, stickers z-20. Below sm the zone
        comes first and the stickers follow in one row.
      */}
      <div
        id="examples"
        className="mx-auto grid w-full max-w-[1040px] scroll-mt-4 sm:px-6 lg:px-0 [--d:clamp(120px,20vw,160px)] sm:grid-cols-[1fr_clamp(320px,calc(100%_-_340px),480px)_1fr] sm:items-center"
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
          className="dropzone relative z-10 flex data-[dragging=true]:border-[4px] min-h-[200px] w-full min-w-0 cursor-pointer flex-col items-center justify-center rounded-sm border-[3px] border-dashed border-ink p-4 text-center has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-[3px] has-[:focus-visible]:outline-ink sm:min-h-[260px]"
        >
          <input
            ref={pickerRef}
            type="file"
            accept="image/*"
            onChange={onInputChange}
            className="sr-only"
          />
          {previewUrl ? (
            <div className="relative h-[170px] w-full sm:h-[230px]">
              <Image
                src={previewUrl}
                alt="Your chosen photo preview"
                fill
                unoptimized
                className="object-contain"
              />
            </div>
          ) : (
            <span className="flex flex-col items-center">
              <svg {...iconProps} width={64} height={64} strokeWidth={2.2}>
                <path d="M12 17V4M6.5 9.5L12 4l5.5 5.5" />
                <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
              </svg>
              <span className="mt-2 font-heading text-xl leading-tight sm:text-2xl">
                Drop your photo here
              </span>
              <span className="mt-1 text-sm font-bold">or click to upload</span>
            </span>
          )}
        </label>
        {right}
      </div>
      {row}

      {error && (
        <p
          role="alert"
          className="mx-auto mt-5 max-w-md rounded-sm border-[3px] border-ink bg-yellow px-3 py-2 text-center text-sm font-bold"
        >
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
        {file && (
          <button
            type="button"
            onClick={() => pickerRef.current?.click()}
            className="btn-brutal btn-secondary bg-white px-5"
          >
            Choose another
          </button>
        )}
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          className="btn-brutal btn-secondary bg-white px-5"
        >
          <svg {...iconProps} width={22} height={22}>
            <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          Take a photo
        </button>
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
      </div>

      <button
        type="button"
        onClick={findMyMemeTwin}
        className="btn-brutal mx-auto mt-5 flex w-full max-w-[640px] bg-yellow text-xl sm:text-2xl"
      >
        Find the meme
        <svg {...iconProps} width={26} height={26} strokeWidth={3}>
          <path d="M4 12h15M13 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  );
}
