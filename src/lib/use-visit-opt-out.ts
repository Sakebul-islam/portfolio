"use client";
import { useSyncExternalStore } from "react";
import { ANALYTICS_OPT_OUT_KEY } from "@/components/Tracker";

const CHANGE = "sk:analytics-optout-change";
const BLOCKED = "blocked";

export function readOptOut(): string | null {
  try {
    return window.localStorage.getItem(ANALYTICS_OPT_OUT_KEY);
  } catch {
    return BLOCKED;
  }
}

/** Returns false when this browser blocks local storage. */
export function writeOptOut(off: boolean) {
  try {
    window.localStorage.setItem(ANALYTICS_OPT_OUT_KEY, off ? "1" : "0");
    window.dispatchEvent(new Event(CHANGE));
    return true;
  } catch {
    return false;
  }
}

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(CHANGE, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(CHANGE, cb);
  };
}

/** Whether visits from this browser are left out of the statistics ("loading" on the server). */
export function useVisitOptOut(): "loading" | "blocked" | "off" | "on" {
  const value = useSyncExternalStore(subscribe, readOptOut, () => "loading");
  if (value === "loading" || value === BLOCKED) return value;
  return value === "1" ? "on" : "off";
}
