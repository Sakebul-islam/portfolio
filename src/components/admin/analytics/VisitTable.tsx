"use client";
import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";

export type VisitRow = {
  id: string;
  time: string;
  page: string;
  ip: string;
  place: string;
  device: string;
  from: string;
  stayed: string;
  /** Everything else, shown when the row is opened. */
  more: [label: string, value: string][];
};

const cell = "py-2 pr-4";

/** Views one by one. The arrow opens a row for the rest of what is known about it. */
export default function VisitTable({ rows }: { rows: VisitRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[920px] text-left text-sm">
        <thead className="text-xs text-dim">
          <tr className="border-b border-line">
            {["Time", "Page", "IP address", "Location", "Device", "Came from", "Stayed"].map((h) => (
              <th key={h} scope="col" className={`${cell} font-normal`}>
                {h}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const on = open === r.id;
            return (
              <Fragment key={r.id}>
                <tr>
                  <td className={`${cell} whitespace-nowrap text-dim`}>{r.time}</td>
                  <td className={`${cell} max-w-[18rem] truncate`} title={r.page}>
                    {r.page}
                  </td>
                  <td className={`${cell} whitespace-nowrap`}>{r.ip || <span className="text-dim">not recorded</span>}</td>
                  <td className={`${cell} max-w-[14rem] truncate text-dim`} title={r.place}>
                    {r.place}
                  </td>
                  <td className={`${cell} whitespace-nowrap text-dim`}>{r.device}</td>
                  <td className={`${cell} max-w-[11rem] truncate text-dim`} title={r.from}>
                    {r.from}
                  </td>
                  <td className={`${cell} whitespace-nowrap text-dim`}>{r.stayed}</td>
                  <td className="w-8">
                    <button
                      type="button"
                      aria-expanded={on}
                      aria-label={`Details of the visit at ${r.time}`}
                      onClick={() => setOpen(on ? null : r.id)}
                      className="grid size-8 place-items-center rounded-md text-dim hover:bg-ink-3 hover:text-paper"
                    >
                      <ChevronDown className={`size-4 ${on ? "rotate-180" : ""}`} />
                    </button>
                  </td>
                </tr>
                {on && (
                  <tr>
                    <td colSpan={8} className="py-3">
                      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 lg:grid-cols-4">
                        {r.more.map(([label, value]) => (
                          <div key={label} className="min-w-0">
                            <dt className="text-xs text-dim">{label}</dt>
                            <dd className="mt-0.5 break-words">{value || "–"}</dd>
                          </div>
                        ))}
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
