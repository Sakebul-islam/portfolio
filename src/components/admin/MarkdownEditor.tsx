"use client";
import { useEffect, useRef, useState } from "react";
import {
  Bold,
  ChevronDown,
  Code,
  Columns2,
  Eye,
  Heading2,
  Heading3,
  Heading4,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  PenLine,
  Pilcrow,
  Quote,
  SquareCode,
  Strikethrough,
  Table,
} from "lucide-react";
import Markdown from "@/components/Markdown";
import Tooltip from "@/components/Tooltip";
import ImageInsertModal from "./ImageInsertModal";

export type EditorMode = "write" | "split" | "preview";

const LANGS = ["tsx", "ts", "jsx", "js", "css", "html", "bash", "json", "md", "text"];
const STYLES = [
  { id: "p", label: "Paragraph", icon: Pilcrow, prefix: "" },
  { id: "h2", label: "Heading 2", icon: Heading2, prefix: "## " },
  { id: "h3", label: "Heading 3", icon: Heading3, prefix: "### " },
  { id: "h4", label: "Heading 4", icon: Heading4, prefix: "#### " },
] as const;

const LIST_RE = /^(\s*)([-*+] \[[ xX]\] |[-*+] |\d+\. |> )/;
const btn = "grid size-8 shrink-0 place-items-center rounded-md text-dim transition hover:bg-ink-3 hover:text-paper active:scale-95";

/** Toolbar button with a tooltip. mouseDown is prevented so the textarea keeps its selection. */
function Tool({ label, keys, onClick, children }: { label: string; keys?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip label={label} hint={keys} side="bottom">
      <button type="button" aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={onClick} className={btn}>
        {children}
      </button>
    </Tooltip>
  );
}

const mod = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";

/**
 * Markdown editor with a formatting toolbar, shortcuts and live preview.
 * Still a plain <textarea name=…> underneath, so the form posts Markdown exactly as before
 * and native undo/redo keeps working.
 */
export default function MarkdownEditor({
  name,
  value,
  onChange,
  mode,
  onModeChange,
  preview,
  placeholder,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  mode: EditorMode;
  onModeChange: (m: EditorMode) => void;
  /** Full article preview for "Preview" mode. */
  preview: React.ReactNode;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<"style" | "code" | null>(null);
  const [imageModal, setImageModal] = useState<{ file: File | null; alt: string } | null>(null);
  const savedSel = useRef<[number, number]>([0, 0]);

  /** Opens the upload/edit modal; remembers where the image should go. */
  function openImage(file: File | null = null) {
    const ta = ref.current;
    if (ta) savedSel.current = [ta.selectionStart, ta.selectionEnd];
    const picked = ta ? ta.value.slice(ta.selectionStart, ta.selectionEnd).trim() : "";
    setMenu(null);
    setImageModal({ file, alt: picked.length < 120 ? picked : "" });
  }

  function insertImage({ url, alt, caption }: { url: string; alt: string; caption: string }) {
    setImageModal(null);
    const ta = ref.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(...savedSel.current);
    const md = `![${alt.replace(/[[\]]/g, "")}](${url})${caption ? `\n*${caption.replace(/\*/g, "")}*` : ""}`;
    block(md);
  }

  const imageFrom = (list: FileList | null | undefined) => [...(list ?? [])].find((f) => f.type.startsWith("image/"));
  const [lineStyle, setLineStyle] = useState<(typeof STYLES)[number]["id"]>("p");
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;

  // Close menus on outside click / Escape.
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof PointerEvent && (e.target as Element).closest("[data-md-menu]")) return;
      setMenu(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  /* ───────── text helpers (keep native undo via execCommand) ───────── */

  function replace(start: number, end: number, text: string, selStart: number, selEnd = selStart) {
    const ta = ref.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(start, end);
    const ok = typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
    if (!ok) ta.setRangeText(text, start, end, "end");
    onChange(ta.value);
    ta.setSelectionRange(selStart, selEnd);
    syncStyle();
  }

  function sel() {
    const ta = ref.current!;
    return { s: ta.selectionStart, e: ta.selectionEnd, v: ta.value };
  }

  /** Expand the selection to whole lines. */
  function lineRange() {
    const { s, e, v } = sel();
    const ls = v.lastIndexOf("\n", s - 1) + 1;
    let le = v.indexOf("\n", e > s && v[e - 1] === "\n" ? e - 1 : e);
    if (le === -1) le = v.length;
    return { ls, le, v };
  }

  function wrap(before: string, after = before, fallback = "text") {
    const { s, e, v } = sel();
    const picked = v.slice(s, e);
    // Already wrapped → unwrap.
    if (picked && v.slice(s - before.length, s) === before && v.slice(e, e + after.length) === after) {
      replace(s - before.length, e + after.length, picked, s - before.length, e - before.length);
      return;
    }
    const inner = picked || fallback;
    replace(s, e, before + inner + after, s + before.length, s + before.length + inner.length);
  }

  /** Toggle a line prefix (list, quote, heading) on every selected line. */
  function prefixLines(make: (i: number) => string, test: RegExp) {
    const { ls, le, v } = lineRange();
    const lines = v.slice(ls, le).split("\n");
    const all = lines.filter((l) => l.trim()).every((l) => test.test(l));
    let n = 0;
    const out = lines
      .map((l) => {
        if (!l.trim() && lines.length > 1) return l;
        const bare = l.replace(LIST_RE, "$1").replace(/^#{1,6}\s+/, "");
        return all ? l.replace(test, "") : make(n++) + bare;
      })
      .join("\n");
    replace(ls, le, out, ls, ls + out.length);
  }

  function setHeading(prefix: string) {
    const { ls, le, v } = lineRange();
    const out = v
      .slice(ls, le)
      .split("\n")
      .map((l) => prefix + l.replace(/^#{1,6}\s+/, ""))
      .join("\n");
    replace(ls, le, out, ls + out.length);
  }

  /** Insert a block on its own lines, with blank lines around it. */
  function block(text: string, selectFrom?: number, selectTo?: number) {
    const { s, e, v } = sel();
    const before = v.slice(0, s);
    const after = v.slice(e);
    const lead = !before ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const trail = !after ? "\n" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    const start = s + lead.length;
    replace(s, e, lead + text + trail, start + (selectFrom ?? text.length), start + (selectTo ?? selectFrom ?? text.length));
  }

  function link(image = false) {
    const { s, e, v } = sel();
    const picked = v.slice(s, e);
    const bang = image ? "!" : "";
    if (/^https?:\/\/\S+$/.test(picked)) {
      const label = image ? "alt text" : "link text";
      replace(s, e, `${bang}[${label}](${picked})`, s + bang.length + 1, s + bang.length + 1 + label.length);
      return;
    }
    const label = picked || (image ? "alt text" : "link text");
    const text = `${bang}[${label}](https://)`;
    const urlAt = s + bang.length + label.length + 3;
    replace(s, e, text, urlAt, urlAt + "https://".length);
  }

  function codeBlock(lang: string) {
    const { s, e, v } = sel();
    const picked = v.slice(s, e).replace(/\n$/, "") || "code";
    const fence = `\`\`\`${lang === "text" ? "" : lang}\n`;
    block(`${fence}${picked}\n\`\`\``, fence.length, fence.length + picked.length);
    setMenu(null);
  }

  const actions = {
    bold: () => wrap("**", "**", "bold text"),
    italic: () => wrap("_", "_", "italic text"),
    strike: () => wrap("~~", "~~", "struck text"),
    code: () => wrap("`", "`", "code"),
    link: () => link(false),
    image: () => link(true),
    ul: () => prefixLines(() => "- ", /^\s*[-*+] (?!\[)/),
    ol: () => prefixLines((i) => `${i + 1}. `, /^\s*\d+\. /),
    task: () => prefixLines(() => "- [ ] ", /^\s*[-*+] \[[ xX]\] /),
    quote: () => prefixLines(() => "> ", /^\s*> /),
    hr: () => block("---"),
    table: () => block("| Column | Column |\n| ------ | ------ |\n| Cell   | Cell   |", 2, 8),
  };

  /** Show which text style the cursor's line has. */
  function syncStyle() {
    const ta = ref.current;
    if (!ta) return;
    const ls = ta.value.lastIndexOf("\n", ta.selectionStart - 1) + 1;
    const m = ta.value.slice(ls, ls + 7).match(/^(#{2,4}) /);
    setLineStyle(m ? (`h${m[1].length}` as "h2" | "h3" | "h4") : "p");
  }

  function onKeyDown(ev: React.KeyboardEvent<HTMLTextAreaElement>) {
    const meta = ev.metaKey || ev.ctrlKey;
    const k = ev.key.toLowerCase();
    if (meta && !ev.altKey) {
      const map: Record<string, () => void> = {
        b: actions.bold,
        i: actions.italic,
        k: actions.link,
        e: actions.code,
        ...(ev.shiftKey ? { x: actions.strike, "7": actions.ol, "8": actions.ul, "9": actions.quote } : {}),
      };
      const fn = map[k];
      if (fn) {
        ev.preventDefault();
        fn();
      }
      return;
    }

    const { s, e, v } = sel();
    // Tab / Shift+Tab: indent or outdent the selected lines.
    if (ev.key === "Tab") {
      ev.preventDefault();
      const { ls, le } = lineRange();
      const lines = v.slice(ls, le).split("\n");
      const out = lines.map((l) => (ev.shiftKey ? l.replace(/^ {1,2}/, "") : "  " + l)).join("\n");
      if (s === e && !ev.shiftKey) replace(s, s, "  ", s + 2);
      else replace(ls, le, out, ls, ls + out.length);
      return;
    }

    // Enter inside a list/quote continues it; Enter on an empty item ends it.
    if (ev.key === "Enter" && !ev.shiftKey && s === e) {
      const ls = v.lastIndexOf("\n", s - 1) + 1;
      const line = v.slice(ls, s);
      const m = line.match(LIST_RE);
      if (!m) return;
      ev.preventDefault();
      if (line.trim() === m[2].trim()) {
        replace(ls, s, "", ls);
        return;
      }
      const num = m[2].match(/^(\d+)\. /);
      const marker = num ? `${Number(num[1]) + 1}. ` : /\[[xX]\]/.test(m[2]) ? m[2].replace(/\[[xX]\]/, "[ ]") : m[2];
      const ins = `\n${m[1]}${marker}`;
      replace(s, s, ins, s + ins.length);
    }
  }

  const sep = <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-line" />;
  const current = STYLES.find((x) => x.id === lineStyle) ?? STYLES[0];
  const showText = mode !== "preview";

  return (
    <div className="min-w-0 rounded-xl border border-line bg-ink">
      {/* Top bar: view switch + stats (sticks while you scroll a long post) */}
      <div className="sticky top-0 z-20 rounded-t-xl border-b border-line bg-ink-2/95 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-2">
          <div className="flex" role="tablist" aria-label="Editor view">
            {(
              [
                ["write", "Write", PenLine],
                ["split", "Split", Columns2],
                ["preview", "Preview", Eye],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                onClick={() => onModeChange(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-sm transition ${
                  mode === id ? "text-paper shadow-[inset_0_-2px_0_var(--volt)]" : "text-dim hover:text-paper"
                } ${id === "split" ? "max-lg:hidden" : ""}`}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          <span className="hidden pr-2 font-mono text-xs text-dim sm:inline">
            {words} words · {Math.max(1, Math.round(words / 220))} min read
          </span>
        </div>

        {/* Formatting toolbar — wraps instead of scrolling (a scroll container would clip the dropdown menus). */}
        {showText && (
          <div className="flex flex-wrap items-center gap-0.5 border-t border-line px-2 py-1.5">
            <div className="relative shrink-0" data-md-menu>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMenu(menu === "style" ? null : "style")}
                aria-haspopup="menu"
                aria-expanded={menu === "style"}
                className="inline-flex h-8 w-[8.5rem] items-center gap-2 rounded-md border border-line bg-ink px-2.5 text-sm text-paper transition hover:border-paper/30"
              >
                <current.icon className="size-4 text-dim" />
                <span className="flex-1 text-left">{current.label}</span>
                <ChevronDown className={`size-3.5 text-dim transition-transform ${menu === "style" ? "rotate-180" : ""}`} />
              </button>
              {menu === "style" && (
                <div role="menu" className="absolute top-full left-0 z-30 mt-1 w-48 rounded-lg border border-line bg-ink-2 p-1 shadow-2xl">
                  {STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setHeading(st.prefix);
                        setMenu(null);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition hover:bg-ink-3 ${
                        st.id === lineStyle ? "text-volt" : "text-paper"
                      } ${st.id === "h2" ? "text-lg font-medium" : st.id === "h3" ? "text-base font-medium" : "text-sm"}`}
                    >
                      <st.icon className="size-4 shrink-0 text-dim" /> {st.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {sep}
            <Tool label="Bold" keys={`${mod}+B`} onClick={actions.bold}>
              <Bold className="size-4" />
            </Tool>
            <Tool label="Italic" keys={`${mod}+I`} onClick={actions.italic}>
              <Italic className="size-4" />
            </Tool>
            <Tool label="Strikethrough" keys={`${mod}+Shift+X`} onClick={actions.strike}>
              <Strikethrough className="size-4" />
            </Tool>
            <Tool label="Inline code" keys={`${mod}+E`} onClick={actions.code}>
              <Code className="size-4" />
            </Tool>
            {sep}
            <Tool label="Link" keys={`${mod}+K`} onClick={actions.link}>
              <Link2 className="size-4" />
            </Tool>
            <Tool label="Image" keys="Upload, crop & edit" onClick={() => openImage()}>
              <ImageIcon className="size-4" />
            </Tool>
            {sep}
            <Tool label="Bulleted list" keys={`${mod}+Shift+8`} onClick={actions.ul}>
              <List className="size-4" />
            </Tool>
            <Tool label="Numbered list" keys={`${mod}+Shift+7`} onClick={actions.ol}>
              <ListOrdered className="size-4" />
            </Tool>
            <Tool label="Checklist" onClick={actions.task}>
              <ListChecks className="size-4" />
            </Tool>
            <Tool label="Quote" keys={`${mod}+Shift+9`} onClick={actions.quote}>
              <Quote className="size-4" />
            </Tool>
            {sep}
            <div className="relative shrink-0" data-md-menu>
              <Tooltip label="Code block" hint="Pick a language" side="bottom">
                <button
                  type="button"
                  aria-label="Code block"
                  aria-haspopup="menu"
                  aria-expanded={menu === "code"}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setMenu(menu === "code" ? null : "code")}
                  className={`inline-flex h-8 shrink-0 items-center gap-0.5 rounded-md px-2 text-dim transition hover:bg-ink-3 hover:text-paper active:scale-95 ${menu === "code" ? "bg-ink-3 text-paper" : ""}`}
                >
                  <SquareCode className="size-4" />
                  <ChevronDown className="size-3" />
                </button>
              </Tooltip>
              {menu === "code" && (
                <div role="menu" className="absolute top-full right-0 z-30 mt-1 grid w-44 grid-cols-2 gap-0.5 rounded-lg border border-line bg-ink-2 p-1 shadow-2xl">
                  {LANGS.map((l) => (
                    <button
                      key={l}
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => codeBlock(l)}
                      className="rounded-md px-2.5 py-1.5 text-left font-mono text-xs text-paper transition hover:bg-ink-3 hover:text-volt"
                    >
                      {l}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Tool label="Table" onClick={actions.table}>
              <Table className="size-4" />
            </Tool>
            <Tool label="Divider" onClick={actions.hr}>
              <Minus className="size-4" />
            </Tool>
          </div>
        )}
      </div>

      <div className={mode === "split" ? "grid lg:grid-cols-2" : ""}>
        <textarea
          ref={ref}
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onSelect={syncStyle}
          onPaste={(e) => {
            const f = imageFrom(e.clipboardData?.files);
            if (f) {
              e.preventDefault();
              openImage(f);
            }
          }}
          onDragOver={(e) => {
            if ([...e.dataTransfer.items].some((i) => i.type.startsWith("image/"))) e.preventDefault();
          }}
          onDrop={(e) => {
            const f = imageFrom(e.dataTransfer.files);
            if (f) {
              e.preventDefault();
              openImage(f);
            }
          }}
          spellCheck
          placeholder={placeholder}
          className={`min-h-[32rem] w-full resize-y bg-transparent px-5 py-4 font-mono text-[13.5px] leading-7 text-paper/90 outline-none [field-sizing:content] placeholder:text-dim/60 ${
            showText ? "block" : "hidden"
          } ${mode === "split" ? "lg:border-r lg:border-line" : ""}`}
        />
        {mode === "split" && (
          <div className="min-w-0 px-6 py-5 max-lg:hidden">
            {value.trim() ? (
              <Markdown>{value}</Markdown>
            ) : (
              <p className="text-sm text-dim">The live preview appears here as you type.</p>
            )}
          </div>
        )}
        {mode === "preview" && preview}
      </div>
      <ImageInsertModal
        open={Boolean(imageModal)}
        initialFile={imageModal?.file}
        defaultAlt={imageModal?.alt}
        onClose={() => {
          setImageModal(null);
          ref.current?.focus();
        }}
        onInsert={insertImage}
      />
    </div>
  );
}
