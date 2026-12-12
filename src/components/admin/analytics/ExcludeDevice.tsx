"use client";
import { useEffect } from "react";
import toast from "react-hot-toast";
import { readOptOut, useVisitOptOut, writeOptOut } from "@/lib/use-visit-opt-out";

/**
 * The admin cookie never reaches the public site, so the owner's own browsing is excluded per browser:
 * opening Analytics marks this browser as "don't count" (once), and this switch flips it.
 */
export default function ExcludeDevice() {
  const state = useVisitOptOut();

  useEffect(() => {
    if (readOptOut() === null) writeOptOut(true);
  }, []);

  if (state === "loading" || state === "blocked") return null;
  const counted = state === "off";

  const toggle = () => {
    if (!writeOptOut(counted)) return void toast.error("This browser blocks local storage.");
    toast.success(counted ? "Your visits from this browser won't be counted." : "Visits from this browser will be counted again.");
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={!counted}
      onClick={toggle}
      className="inline-flex h-9 items-center gap-2.5 rounded-lg border border-line px-3 text-xs text-dim transition hover:text-paper"
    >
      <span className={`relative h-4 w-7 rounded-full transition ${counted ? "bg-ink-3" : "bg-paper"}`}>
        <span className={`absolute top-0.5 size-3 rounded-full transition-[left] ${counted ? "left-0.5 bg-dim" : "left-3.5 bg-ink"}`} />
      </span>
      Ignore my visits from this browser
    </button>
  );
}
