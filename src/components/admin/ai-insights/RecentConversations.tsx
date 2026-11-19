"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";

export type ConversationItem = {
  id: string;
  question: string;
  reply: string;
  answered: boolean;
  model: string;
  seconds: string;
  when: string;
  ago: string;
};

/** Latest questions with the assistant's reply (click a row to read the full reply). */
export default function RecentConversations({ items }: { items: ConversationItem[] }) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="-mx-5 overflow-x-auto sm:mx-0">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs text-dim">
          <tr className="border-b border-line">
            <th className="py-2 pr-3 pl-5 font-normal sm:pl-0">Question</th>
            <th className="px-3 py-2 font-normal">Reply</th>
            <th className="px-3 py-2 font-normal">Result</th>
            <th className="px-3 py-2 font-normal">Model</th>
            <th className="py-2 pr-5 pl-3 text-right font-normal sm:pr-0">When</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((c) => {
            const expanded = open === c.id;
            return (
              <tr key={c.id} className="align-top">
                <td className="max-w-[260px] py-3 pr-3 pl-5 break-words sm:pl-0">{c.question}</td>
                <td className="max-w-[360px] px-3 py-3">
                  {c.reply ? (
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : c.id)}
                      className="group flex w-full items-start gap-1.5 text-left text-dim hover:text-paper"
                    >
                      <span className={`min-w-0 flex-1 whitespace-pre-line break-words ${expanded ? "text-paper/90" : "line-clamp-2"}`}>{c.reply}</span>
                      <ChevronDown className={`mt-0.5 size-3.5 shrink-0 transition ${expanded ? "rotate-180" : ""}`} />
                    </button>
                  ) : (
                    <span className="text-dim/70 italic">No reply (AI unavailable)</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <span
                    className={`inline-flex rounded-full border px-2 py-0.5 text-xs whitespace-nowrap ${
                      c.answered ? "border-volt/30 bg-volt/10 text-volt" : "border-iris/30 bg-iris/10 text-iris"
                    }`}
                  >
                    {c.answered ? "Answered" : "Couldn’t answer"}
                  </span>
                </td>
                <td className="px-3 py-3 font-mono text-xs whitespace-nowrap text-dim">
                  {c.model || "—"}
                  {c.seconds && <span className="block text-dim/70">{c.seconds}</span>}
                </td>
                <td className="py-3 pr-5 pl-3 text-right text-xs whitespace-nowrap text-dim sm:pr-0" title={c.when}>
                  {c.ago}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
