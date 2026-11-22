"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Maximize, Minimize } from "lucide-react";

const LABEL: Record<string, string> = { docx: "Word document", xlsx: "Excel workbook", pptx: "PowerPoint presentation" };

/**
 * Word / Excel / PowerPoint viewer: Microsoft's Office viewer in a frame, reading the file from this
 * site's public /raw link (slides with a presenter view for PowerPoint, sheets with tabs for Excel).
 * It needs a public address, so it can't load files from a local dev server.
 */
export default function OfficeViewer({ fileUrl, ext }: { fileUrl: string; ext: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [full, setFull] = useState(false);
  const local = /^https?:\/\/(localhost|127\.|\[::1\])/.test(fileUrl);

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  if (local)
    return (
      <div className="rounded-xl border border-line bg-ink-2 p-10 text-center text-sm text-dim">
        The {LABEL[ext] ?? "document"} viewer works on the live site (it needs a public link). Download the file to open it here.
      </div>
    );

  return (
    <div ref={wrap} className="flex flex-col overflow-hidden rounded-xl border border-line bg-ink-2">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-xs text-dim">
        <span>{LABEL[ext] ?? "Document"}</span>
        <span className="hidden sm:inline">· Viewer by Microsoft Office</span>
        <button
          type="button"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen())}
          aria-label={full ? "Exit full screen" : "Full screen"}
          className="ml-auto grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper"
        >
          {full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
        </button>
      </div>
      <div className={`relative bg-white ${full ? "h-[calc(100vh-49px)]" : ext === "pptx" ? "aspect-[16/10] max-h-[80vh] min-h-[420px]" : "h-[80vh]"}`}>
        {!loaded && (
          <div className="absolute inset-0 grid place-items-center bg-ink-2 text-sm text-dim">
            <span className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" /> Opening {LABEL[ext]?.toLowerCase() ?? "document"}…
            </span>
          </div>
        )}
        <iframe
          src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl)}`}
          title={LABEL[ext] ?? "Document"}
          onLoad={() => setLoaded(true)}
          allowFullScreen
          referrerPolicy="no-referrer"
          className="size-full border-0"
        />
      </div>
    </div>
  );
}
