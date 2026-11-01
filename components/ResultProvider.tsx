"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

interface PhotoContextValue {
  /** Object URL of the photo the user picked, or null. */
  photoUrl: string | null;
  /** Stores a photo. Pass a fresh object URL: the provider owns it and revokes it. */
  setPhotoUrl: (url: string) => void;
  /** Start over: drops the photo and revokes its object URL. */
  clearPhoto: () => void;
}

const PhotoContext = createContext<PhotoContextValue | null>(null);

function revoke(url: string | null): void {
  if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
}

/**
 * Holds the user's photo in memory only. Nothing is written to localStorage,
 * sessionStorage, a server or the URL, so a page refresh starts over by design.
 */
export function ResultProvider({ children }: { children: ReactNode }) {
  const [photoUrl, setPhotoState] = useState<string | null>(null);
  const current = useRef<string | null>(null);

  const setPhotoUrl = useCallback((next: string) => {
    if (current.current !== next) revoke(current.current);
    current.current = next;
    setPhotoState(next);
  }, []);

  const clearPhoto = useCallback(() => {
    revoke(current.current);
    current.current = null;
    setPhotoState(null);
  }, []);

  const value = useMemo(() => ({ photoUrl, setPhotoUrl, clearPhoto }), [photoUrl, setPhotoUrl, clearPhoto]);
  return <PhotoContext.Provider value={value}>{children}</PhotoContext.Provider>;
}

export function usePhoto(): PhotoContextValue {
  const ctx = useContext(PhotoContext);
  if (!ctx) throw new Error("usePhoto must be used inside <ResultProvider>");
  return ctx;
}
