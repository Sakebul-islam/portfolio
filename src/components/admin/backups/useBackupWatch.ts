"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import type { LastResult } from "@/lib/features/backups";

const POLL_MS = 20_000;
/** The scheduler runs every 2 minutes, so the backup lands within 2 minutes of its time — watch for 10 to be safe. */
const WINDOW_MS = 10 * 60_000;

/**
 * Keeps the Backups page current around the automatic backup: from the scheduled time it refreshes the page
 * every 20 s (only while the tab is visible) until the new backup shows up, then toasts the result.
 * Returns true while it's waiting for the backup.
 */
export function useBackupWatch({ next, active, last }: { next: string | null; active: boolean; last: LastResult | null }) {
  const router = useRouter();
  const [watching, setWatching] = useState(false);

  // Watch from the scheduled time (or right away when it's already due) for up to WINDOW_MS.
  useEffect(() => {
    if (!active) return;
    const start = next ? Date.parse(next) : Date.now();
    if (Date.now() > start + WINDOW_MS) return; // long overdue: the scheduler isn't running, polling won't help

    let poll: ReturnType<typeof setInterval> | undefined;
    let stop: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const begin = setTimeout(
      () => {
        setWatching(true);
        poll = setInterval(refresh, POLL_MS);
        document.addEventListener("visibilitychange", onVisible);
        stop = setTimeout(() => {
          clearInterval(poll);
          document.removeEventListener("visibilitychange", onVisible);
          setWatching(false);
        }, start + WINDOW_MS - Date.now());
      },
      Math.max(0, start - Date.now()) + 1000,
    );

    return () => {
      clearTimeout(begin);
      clearInterval(poll);
      clearTimeout(stop);
      document.removeEventListener("visibilitychange", onVisible);
      setWatching(false);
    };
  }, [next, active, router]);

  // When a new automatic backup appears after a refresh, say so.
  const seen = useRef(last?.at ?? null);
  useEffect(() => {
    const at = last?.at ?? null;
    if (at && at !== seen.current && last?.trigger === "auto") {
      if (last.ok) toast.success("Automatic backup saved to Cloudinary");
      else toast.error(`Automatic backup failed: ${last.error ?? "unknown error"}`);
    }
    seen.current = at;
  }, [last]);

  return watching;
}
