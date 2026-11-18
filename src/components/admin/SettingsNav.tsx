"use client";
import { useEffect, useState } from "react";

/** Settings sub-menu: highlights the section currently on screen (scroll-spy) and the one you click. */
export default function SettingsNav({ items }: { items: { id: string; label: string }[] }) {
  const [active, setActive] = useState(items[0]?.id);

  useEffect(() => {
    const visible = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.set(e.target.id, e.boundingClientRect.top);
          else visible.delete(e.target.id);
        }
        // The top-most visible section wins.
        const top = [...visible.entries()].sort((a, b) => a[1] - b[1])[0];
        if (top) setActive(top[0]);
      },
      { rootMargin: "-10% 0px -55% 0px" },
    );
    items.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [items]);

  return (
    <ul className="sticky top-6 space-y-1 text-sm">
      {items.map(({ id, label }) => {
        const on = active === id;
        return (
          <li key={id}>
            <a
              href={`#${id}`}
              onClick={() => setActive(id)}
              aria-current={on ? "true" : undefined}
              className={`relative block rounded-lg px-3 py-1.5 transition ${on ? "bg-volt/10 font-medium text-paper" : "text-dim hover:bg-ink-2 hover:text-paper"}`}
            >
              {on && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-volt" />}
              {label}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
