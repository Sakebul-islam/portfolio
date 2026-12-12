"use client";
import { useEffect, useRef, useState } from "react";

type Tab = { id: string; label: string; content: React.ReactNode };

/**
 * Settings as real tabs: one section at a time.
 * - vertical list on desktop, horizontal scrollable bar on small screens
 * - remembers the open tab in the URL (#seo), so refresh / shared links keep it
 * - arrow keys move between tabs
 * - inactive panels stay mounted (hidden), so unsaved edits survive switching tabs
 */
export default function SettingsTabs({ tabs }: { tabs: Tab[] }) {
  const [active, setActive] = useState(tabs[0]?.id);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Open the tab named in the URL hash (and follow back/forward).
  useEffect(() => {
    const sync = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (tabs.some((t) => t.id === id)) setActive(id);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [tabs]);

  // Keep the active tab visible in the horizontal bar on phones (also when opened from a #link).
  useEffect(() => {
    refs.current[active ?? ""]?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);

  function open(id: string, focus = false) {
    setActive(id);
    history.replaceState(null, "", `#${id}`);
    if (focus) refs.current[id]?.focus();
  }

  function onKey(e: React.KeyboardEvent) {
    const i = tabs.findIndex((t) => t.id === active);
    const next = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    open(tabs[(next + tabs.length) % tabs.length].id, true);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[210px_minmax(0,1fr)]">
      <div
        role="tablist"
        aria-label="Settings sections"
        aria-orientation="vertical"
        onKeyDown={onKey}
        className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:sticky lg:top-6 lg:mx-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0 lg:pb-0 [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`panel-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => open(t.id)}
              className={`shrink-0 rounded-md px-3 py-1.5 text-left text-sm whitespace-nowrap transition ${
                on ? "bg-ink-3 font-medium text-paper" : "text-dim hover:bg-ink-2 hover:text-paper"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="min-w-0">
        {tabs.map((t) => (
          <div
            key={t.id}
            id={`panel-${t.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${t.id}`}
            hidden={t.id !== active}
          >
            {t.content}
          </div>
        ))}
      </div>
    </div>
  );
}
