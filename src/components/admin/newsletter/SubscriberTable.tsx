"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Download, Search, Trash2, Users } from "lucide-react";
import { deleteSubscriber } from "@/app/admin/newsletter-actions";
import { inputCls } from "../fields";

type Subscriber = { id: string; email: string; status: string; source: string; createdAt: string; confirmedAt: string | null };
type Filter = "all" | "active" | "pending" | "unsubscribed";

const STATUS_STYLE: Record<string, string> = {
  active: "border-volt/40 bg-volt/10 text-volt",
  pending: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  unsubscribed: "border-line text-dim",
};
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" });
/** CSV cell. Values starting with = + - @ (or tab / CR) get a leading apostrophe, so a spreadsheet never runs them as a formula. */
const csvCell = (raw: string) => {
  const v = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};

/** Subscriber list: search, status filter, remove, and CSV export of active addresses. */
export default function SubscriberTable({ subscribers }: { subscribers: Subscriber[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const counts = useMemo(() => {
    const c = { all: subscribers.length, active: 0, pending: 0, unsubscribed: 0 } as Record<Filter, number>;
    for (const s of subscribers) if (s.status in c) c[s.status as Filter]++;
    return c;
  }, [subscribers]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return subscribers.filter((s) => (filter === "all" || s.status === filter) && (!needle || s.email.includes(needle) || s.source.includes(needle)));
  }, [subscribers, q, filter]);

  function exportCsv() {
    const active = subscribers.filter((s) => s.status === "active");
    if (!active.length) return toast.error("No active subscribers to export yet.");
    const csv = ["email,confirmed_at,source", ...active.map((s) => [s.email, s.confirmedAt ?? "", s.source].map(csvCell).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${active.length} active subscriber${active.length === 1 ? "" : "s"}`);
  }

  async function remove(s: Subscriber) {
    const ok = await confirmDialog({
      title: "Remove this subscriber?",
      message: (
        <>
          <span className="text-paper">{s.email}</span> stops getting new posts. This can&apos;t be undone — they can subscribe again later.
        </>
      ),
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteSubscriber(s.id);
      if (r.error) toast.error(r.error);
      else {
        toast.success("Subscriber removed");
        router.refresh();
      }
    });
  }

  return (
    <section className="rounded-2xl border border-line bg-ink-2 p-5 pb-24 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-medium">
          <Users className="size-4 text-volt" /> Subscribers
        </h2>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3.5 text-sm text-dim transition hover:text-paper"
        >
          <Download className="size-4" /> Export CSV
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search subscribers</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dim" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search email or source…" className={`${inputCls} pl-9`} />
        </label>
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5 text-sm">
          {(["all", "active", "pending", "unsubscribed"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-full border px-3 py-1.5 capitalize transition ${filter === f ? "border-volt bg-volt text-ink" : "border-line text-dim hover:text-paper"}`}
            >
              {f} <span className="font-mono text-xs opacity-70">{counts[f]}</span>
            </button>
          ))}
        </div>
      </div>

      {subscribers.length === 0 ? (
        <div className="mt-5 grid place-items-center rounded-xl border border-dashed border-line p-12 text-center text-sm text-dim">
          <Users className="mb-3 size-7" />
          No subscribers yet. The sign-up box is on the blog and under every article.
        </div>
      ) : rows.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-line p-8 text-center text-sm text-dim">No subscribers match.</p>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-line bg-ink/40 text-xs text-dim">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Email</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Source</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Joined</th>
                <th scope="col" className="px-4 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.slice(0, 500).map((s) => (
                <tr key={s.id} className="hover:bg-ink/30">
                  <td className="max-w-[18rem] truncate px-4 py-2.5">{s.email}</td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLE[s.status] ?? "border-line text-dim"}`}>{s.status}</span>
                  </td>
                  <td className="max-w-[12rem] truncate px-4 py-2.5 font-mono text-xs text-dim">{s.source || "—"}</td>
                  <td className="px-4 py-2.5 text-xs whitespace-nowrap text-dim" title={s.confirmedAt ? `Active since ${fmtDay(s.confirmedAt)}` : "Not active"}>
                    {fmtDay(s.createdAt)}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => remove(s)}
                      aria-label={`Remove ${s.email}`}
                      className="grid size-8 place-items-center rounded-lg text-dim transition hover:bg-red-500/10 hover:text-red-300"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 500 && <p className="border-t border-line px-4 py-2.5 text-xs text-dim">Showing 500 of {rows.length} — search to narrow it down.</p>}
        </div>
      )}
    </section>
  );
}
