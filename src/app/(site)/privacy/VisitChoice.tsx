"use client";
import { useState } from "react";
import { useVisitOptOut, writeOptOut } from "@/lib/use-visit-opt-out";

/** Lets a visitor stop (or resume) the recording of their visits in this browser. */
export default function VisitChoice() {
  const state = useVisitOptOut();
  const [failed, setFailed] = useState(false);
  const off = state === "on";

  return (
    <div className="rounded-xl border border-line bg-ink-2 p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
      <p role="status" className="text-paper">
        {state === "blocked" || failed
          ? "Your browser blocks local storage, so this choice can't be saved. Email me and I'll delete your visits instead."
          : off
            ? "Your visits from this browser are not recorded."
            : "Your visits from this browser are recorded."}
      </p>
      {state !== "blocked" && (
        <button
          type="button"
          disabled={state === "loading"}
          onClick={() => setFailed(!writeOptOut(!off))}
          className="btn btn-ghost mt-4 h-11 shrink-0 rounded-md px-5 text-sm sm:mt-0"
        >
          {off ? "Record my visits again" : "Don't record my visits"}
        </button>
      )}
    </div>
  );
}
