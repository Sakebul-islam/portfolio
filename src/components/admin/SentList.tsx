"use client";
import Pager, { usePaged } from "./Pager";

export type SentItem = { id: string; to: string; cc: string; subject: string; body: string; from: string; when: string };

/** Emails sent from the admin, newest first. Click one to read it. */
export default function SentList({ items }: { items: SentItem[] }) {
  const { rows, pager } = usePaged(items, 10);
  return (
    <>
      <ul className="divide-y divide-line">
        {rows.map((e) => (
          <li key={e.id} className="py-2.5">
            <details>
              <summary className="cursor-pointer list-none">
                <span className="block truncate text-sm">{e.subject}</span>
                <span className="block truncate text-xs text-dim">
                  To {e.to}
                  {e.cc && `, cc ${e.cc}`} · {e.when}
                </span>
              </summary>
              <p className="mt-2 max-h-64 overflow-y-auto rounded-lg bg-ink p-3 text-xs leading-relaxed break-words whitespace-pre-wrap text-paper/85" data-lenis-prevent>
                {e.body}
              </p>
              <p className="mt-1 text-xs text-dim">From {e.from}</p>
            </details>
          </li>
        ))}
      </ul>
      <Pager {...pager} label="Sent email pages" className="border-t border-line pt-4" />
    </>
  );
}
