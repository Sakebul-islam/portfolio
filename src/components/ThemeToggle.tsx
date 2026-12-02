"use client";
import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

const listeners = new Set<() => void>();
const read = (): Theme => (typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? "light" : "dark");

function setTheme(next: Theme) {
  const html = document.documentElement;
  if (next === "light") html.dataset.theme = "light";
  else delete html.dataset.theme;
  try {
    localStorage.setItem("theme", next);
  } catch {
    /* private mode — the choice just isn't remembered */
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", next === "light" ? "#f5f4ef" : "#0a0a0b");
  listeners.forEach((l) => l());
}

/** Light / dark switch for the public site (the choice is saved in this browser; dark is the default). */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    read,
    () => "dark" as Theme,
  );
  const light = theme === "light";
  return (
    <button
      type="button"
      onClick={() => setTheme(light ? "dark" : "light")}
      aria-label={light ? "Switch to dark theme" : "Switch to light theme"}
      title={light ? "Dark theme" : "Light theme"}
      className={`btn btn-ghost size-10 rounded-full ${className}`}
    >
      {light ? <Moon className="size-4" /> : <Sun className="size-4" />}
    </button>
  );
}
