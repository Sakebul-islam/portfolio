"use client";
import { useState } from "react";
import { Plus, X } from "lucide-react";

const MAX = 6;

/** Chip-style tag picker. Writes a comma-separated value into a hidden input named `name`. */
export default function TagInput({
  name,
  value,
  onChange,
  suggestions = [],
}: {
  name: string;
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
}) {
  const [draft, setDraft] = useState("");
  const lower = value.map((t) => t.toLowerCase());

  const add = (raw: string) => {
    const parts = raw
      .split(",")
      .map((t) => t.trim().replace(/\s+/g, " ").slice(0, 40))
      .filter(Boolean);
    const next = [...value];
    for (const p of parts) if (next.length < MAX && !next.some((t) => t.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setDraft("");
  };
  const remove = (t: string) => onChange(value.filter((x) => x !== t));
  const unused = suggestions.filter((s) => !lower.includes(s.toLowerCase())).slice(0, 12);

  return (
    <div className="space-y-2">
      <input type="hidden" name={name} value={value.join(", ")} />
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-line bg-ink p-1.5 focus-within:border-volt/60">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full border border-volt/30 bg-volt/10 py-0.5 pr-1 pl-2.5 text-xs text-volt">
            {t}
            <button type="button" onClick={() => remove(t)} aria-label={`Remove ${t}`} className="grid size-4 place-items-center rounded-full hover:bg-volt/20">
              <X className="size-3" />
            </button>
          </span>
        ))}
        {value.length < MAX && (
          <input
            value={draft}
            onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setDraft(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault(); // don't submit the form
                if (draft.trim()) add(draft);
              } else if (e.key === "Backspace" && !draft && value.length) remove(value[value.length - 1]);
            }}
            onBlur={() => draft.trim() && add(draft)}
            placeholder={value.length ? "Add another…" : "Type a tag, press Enter"}
            className="min-w-28 flex-1 bg-transparent px-1.5 py-1 text-sm outline-none placeholder:text-dim/70"
          />
        )}
      </div>
      {unused.length > 0 && value.length < MAX && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-dim">Used before:</span>
          {unused.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => add(s)}
              className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs text-dim transition hover:border-volt/40 hover:text-paper"
            >
              <Plus className="size-3" /> {s}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-dim">Up to {MAX} tags. They show as chips on the blog and power the tag filter.</p>
    </div>
  );
}
