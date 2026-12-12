"use client";
import { useEffect, useSyncExternalStore } from "react";
import toast from "react-hot-toast";
import { ANALYTICS_OPT_OUT_KEY } from "@/components/Tracker";

const CHANGE = "sk:analytics-optout-change";
const BLOCKED = "blocked";

function read(): string | null {
  try {
    return window.localStorage.getItem(ANALYTICS_OPT_OUT_KEY);
  } catch {
    return BLOCKED;
  }
}

function write(value: "0" | "1") {
  try {
    window.localStorage.setItem(ANALYTICS_OPT_OUT_KEY, value);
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

/**
 * The admin cookie never reaches the public site, so the owner's own browsing is excluded per browser:
 * opening Analytics marks this browser as "don't count" (once), and this switch flips it.
 */
export default function ExcludeDevice() {
  const value = useSyncExternalStore(subscribe, read, () => BLOCKED);

  useEffect(() => {
    if (read() === null) write("1");
  }, []);

  if (value === BLOCKED) return null;
  const counted = value === "0";

  const toggle = () => {
    if (!write(counted ? "1" : "0")) return void toast.error("This browser blocks local storage.");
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
