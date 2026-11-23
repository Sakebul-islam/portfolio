"use client";
import { useTransition } from "react";
import { LayoutGrid, List } from "lucide-react";
import { setProjectsView } from "@/app/admin/actions";

export type ListView = "grid" | "list";

/** Grid / list switch for Admin → Projects. The server action stores the choice in a cookie and re-renders the list. */
export default function ViewToggle({ value }: { value: ListView }) {
  const [pending, start] = useTransition();
  const pick = (v: ListView) => {
    if (v === value) return;
    start(() => setProjectsView(v));
  };
  const opts = [
    { v: "grid" as const, label: "Grid view", Icon: LayoutGrid },
    { v: "list" as const, label: "List view", Icon: List },
  ];
  return (
    <div role="group" aria-label="Layout" className={`inline-flex rounded-lg border border-line bg-ink-2 p-0.5 ${pending ? "opacity-60" : ""}`}>
      {opts.map(({ v, label, Icon }) => (
        <button
          key={v}
          type="button"
          onClick={() => pick(v)}
          aria-pressed={value === v}
          aria-label={label}
          title={label}
          className={`grid size-8 place-items-center rounded-md transition ${value === v ? "bg-paper text-ink" : "text-dim hover:text-paper"}`}
        >
          <Icon className="size-4" />
        </button>
      ))}
    </div>
  );
}
