"use client";

import { useEffect } from "react";
import MessagePage from "@/components/MessagePage";

/** Shown when something in a page crashes. Your photo is not stored anywhere, so the safest fix is to start over. */
export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("[MemeMatch] page crashed", error);
  }, [error]);
  return (
    <MessagePage code="Oops" title="Something broke">
      Sorry about that. Head back to the start and try again.
    </MessagePage>
  );
}
