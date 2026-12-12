"use client";
import { useState } from "react";
import Pager, { usePaged } from "@/components/admin/Pager";
import { inputCls } from "../fields";
import VisitTable, { type VisitRow } from "./VisitTable";

/** Every page view of the day, newest first, with a search over what the table shows. */
export default function TodayVisits({ rows }: { rows: VisitRow[] }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const found = needle ? rows.filter((r) => [r.page, r.ip, r.place, r.device, r.from, ...r.more.map((m) => m[1])].some((v) => v.toLowerCase().includes(needle))) : rows;
  const { rows: shown, pager } = usePaged(found, 20, needle);
  return (
    <>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search today's visits"
        placeholder="Search IP, city, page or browser"
        className={`${inputCls} mb-3 sm:max-w-xs`}
      />
      {shown.length ? <VisitTable rows={shown} /> : <p className="py-4 text-sm text-dim">No visit matches “{q.trim()}”.</p>}
      <Pager {...pager} label="Visit pages" className="mt-3" />
    </>
  );
}
