"use client";
import { useMemo, useState } from "react";
import { Check, Copy, Search, Table2, TextWrap, FileText } from "lucide-react";

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
function parseCsv(text: string, maxRows: number) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const MAX_ROWS = 5000;

/** Plain-text viewer (line numbers, wrap, copy) and, for CSV, a table view with a filter. */
export default function TextViewer({ text, csv, truncated }: { text: string; csv: boolean; truncated: boolean }) {
  const [mode, setMode] = useState<"table" | "text">(csv ? "table" : "text");
  const [wrap, setWrap] = useState(true);
  const [copied, setCopied] = useState(false);
  const [q, setQ] = useState("");
  const rows = useMemo(() => (csv ? parseCsv(text, MAX_ROWS + 1) : []), [csv, text]);
  const [head, ...body] = rows;
  const cols = Math.max(0, ...rows.map((r) => r.length));
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? body.filter((r) => r.some((c) => c.toLowerCase().includes(needle))) : body;
  }, [body, q]);
  const lines = useMemo(() => text.replace(/\r?\n$/, "").split(/\r?\n/), [text]);

  const tab = (m: "table" | "text", label: string, Icon: typeof Table2) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      aria-pressed={mode === m}
      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 ${mode === m ? "bg-ink-3 text-paper" : "hover:text-paper"}`}
    >
      <Icon className="size-3.5" /> {label}
    </button>
  );

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-ink-2">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2 text-xs text-dim">
        {csv && (
          <>
            {tab("table", "Table", Table2)}
            {tab("text", "Text", FileText)}
            <span className="mx-1 h-5 w-px bg-line" />
          </>
        )}
        {mode === "table" ? (
          <label className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-ink px-2">
            <Search className="size-3.5" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter rows" className="w-36 bg-transparent text-paper outline-none placeholder:text-dim" />
          </label>
        ) : (
          <button
            type="button"
            onClick={() => setWrap((w) => !w)}
            aria-pressed={wrap}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 hover:text-paper ${wrap ? "text-volt" : ""}`}
          >
            <TextWrap className="size-3.5" /> Wrap lines
          </button>
        )}
        <span className="ml-2 font-mono">
          {mode === "table" ? `${filtered.length.toLocaleString()} rows × ${cols} columns` : `${lines.length.toLocaleString()} lines`}
          {truncated || body.length > MAX_ROWS ? " (preview)" : ""}
        </span>
        <button
          type="button"
          onClick={() => navigator.clipboard.writeText(text).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
          className="ml-auto flex items-center gap-1.5 rounded-md px-2.5 py-1.5 hover:bg-ink-3 hover:text-paper"
        >
          {copied ? <Check className="size-3.5 text-volt" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="max-h-[78vh] overflow-auto">
        {mode === "table" ? (
          <table className="w-max min-w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-ink-3 text-left">
              <tr>
                <th className="border-b border-line px-3 py-2 text-right font-mono text-xs font-normal text-dim">#</th>
                {Array.from({ length: cols }, (_, i) => (
                  <th key={i} className="border-b border-l border-line px-3 py-2 font-medium whitespace-nowrap">
                    {head?.[i] ?? ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, MAX_ROWS).map((r, i) => (
                <tr key={i} className="odd:bg-white/[0.02] hover:bg-volt/5">
                  <td className="border-b border-line/60 px-3 py-1.5 text-right font-mono text-xs text-dim">{i + 1}</td>
                  {Array.from({ length: cols }, (_, j) => (
                    <td key={j} className="max-w-[28rem] truncate border-b border-l border-line/60 px-3 py-1.5" title={r[j]}>
                      {r[j] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse font-mono text-[13px] leading-relaxed">
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="align-top hover:bg-white/[0.03]">
                  <td className="w-px border-r border-line/60 px-3 text-right text-dim select-none">{i + 1}</td>
                  <td className={`px-4 text-paper/90 ${wrap ? "break-all whitespace-pre-wrap" : "whitespace-pre"}`}>{l || " "}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
