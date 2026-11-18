"use client";
import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { ExternalLink, LoaderCircle, RefreshCw, Sparkles, Wand2, X } from "lucide-react";
import { savePost } from "@/app/admin/actions";
import { generatePostDraft, type DraftRequest } from "@/app/admin/ai-actions";
import Markdown from "@/components/Markdown";
import { LogoMark } from "@/components/Logo";
import { slugify } from "@/lib/slug";
import { Field, ImageField, SaveButton, Toggle, inputCls, useResultToast } from "./fields";
import TagInput from "./TagInput";

export type PostInput = {
  id?: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverUrl: string | null;
  tags: string[];
  published: boolean;
  publishedAt?: Date | null;
};

const fmtDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Dhaka" });

/* ───────── AI writer panel ───────── */

function AiWriter({ onDraft, onClose }: { onDraft: (d: Awaited<ReturnType<typeof generatePostDraft>>["draft"]) => void; onClose: () => void }) {
  const [notes, setNotes] = useState("");
  const [tone, setTone] = useState<DraftRequest["tone"]>("friendly");
  const [length, setLength] = useState<DraftRequest["length"]>("medium");
  const [language, setLanguage] = useState<DraftRequest["language"]>("English");
  const [pending, start] = useTransition();

  const pill = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs capitalize transition ${active ? "border-volt bg-volt text-ink" : "border-line text-dim hover:text-paper"}`;

  return (
    <div className="relative overflow-hidden rounded-xl border border-volt/30 bg-gradient-to-br from-volt/[0.07] via-ink-2 to-ink-2 p-5">
      <span aria-hidden className="absolute -top-16 -right-16 size-40 rounded-full bg-volt/10 blur-3xl" />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-medium">
            <Sparkles className="size-4 text-volt" /> Write with AI
          </p>
          <p className="mt-0.5 text-sm text-dim">
            Paste notes, bullet points or a rough draft — Gemini turns it into a complete post. You review before publishing.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close AI writer" className="grid size-8 place-items-center rounded-lg text-dim hover:bg-ink-3 hover:text-paper">
          <X className="size-4" />
        </button>
      </div>

      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={7}
        maxLength={12000}
        placeholder={"e.g.\n- AI image detection isn't a yes/no test\n- C2PA metadata: strong but fragile\n- SynthID watermarks survive some crops\n- classifiers false-positive on real photos\n- takeaway: treat detection as evidence, not a verdict"}
        className={`${inputCls} relative mt-4 resize-y leading-relaxed`}
      />

      <div className="relative mt-3 flex flex-wrap items-center gap-x-5 gap-y-3 text-xs text-dim">
        <span className="flex flex-wrap items-center gap-1.5">
          Tone
          {(["friendly", "professional", "technical", "storytelling"] as const).map((t) => (
            <button type="button" key={t} onClick={() => setTone(t)} className={pill(tone === t)}>
              {t}
            </button>
          ))}
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          Length
          {(["short", "medium", "long"] as const).map((l) => (
            <button type="button" key={l} onClick={() => setLength(l)} className={pill(length === l)}>
              {l}
            </button>
          ))}
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          Language
          {(["English", "Bangla"] as const).map((l) => (
            <button type="button" key={l} onClick={() => setLanguage(l)} className={pill(language === l)}>
              {l === "Bangla" ? "বাংলা" : l}
            </button>
          ))}
        </span>
      </div>

      <div className="relative mt-4 flex items-center justify-between gap-3">
        <span className="font-mono text-xs text-dim">{notes.length.toLocaleString()} / 12,000</span>
        <button
          type="button"
          disabled={pending || notes.trim().length < 20}
          onClick={() =>
            start(async () => {
              const t = toast.loading("Writing your post… this takes ~10–30 seconds");
              const res = await generatePostDraft({ notes, tone, length, language });
              if (res.draft) {
                onDraft(res.draft);
                toast.success("Draft ready — review it, then save", { id: t });
              } else toast.error(res.error ?? "Something went wrong", { id: t, duration: 7000 });
            })
          }
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-5 text-sm font-medium text-ink transition disabled:opacity-50"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
          {pending ? "Writing…" : "Generate post"}
        </button>
      </div>
    </div>
  );
}

/* ───────── article-style preview (mirrors /blog/[slug]) ───────── */

function ArticlePreview({ title, excerpt, tags, coverUrl, content, date }: { title: string; excerpt: string; tags: string[]; coverUrl: string; content: string; date: Date }) {
  const words = content.trim() ? content.trim().split(/\s+/).length : 0;
  return (
    <div className="bg-ink px-5 py-10 sm:px-10">
      <div className="mx-auto max-w-2xl">
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <span key={t} className="rounded-full border border-volt/30 bg-volt/10 px-3 py-1 text-xs text-volt">
                {t}
              </span>
            ))}
          </div>
        )}
        <h1 className="mt-5 text-4xl leading-[1.05] font-medium tracking-[-0.03em] break-words text-balance">
          {title || <span className="text-dim/50">Your title appears here</span>}
        </h1>
        {excerpt && <p className="mt-4 text-lg leading-relaxed text-dim">{excerpt}</p>}
        <div className="mt-6 flex items-center gap-3 border-y border-line py-3">
          <LogoMark className="size-8" />
          <div className="leading-tight">
            <p className="text-sm font-medium">Sakebul Islam</p>
            <p className="font-mono text-xs text-dim">
              {fmtDate(date)} · {Math.max(1, Math.round(words / 220))} min read
            </p>
          </div>
        </div>
      </div>
      {coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverUrl} alt="" className="mx-auto mt-8 aspect-[16/9] w-full max-w-3xl rounded-2xl border border-line object-cover" />
      )}
      <div className="mx-auto mt-8 max-w-2xl break-words">
        {content.trim() ? <Markdown className="prose-lg">{content}</Markdown> : <p className="text-dim">Start writing to see the article here.</p>}
      </div>
    </div>
  );
}

/* ───────── editor ───────── */

export default function PostEditor({ post, created, allTags = [] }: { post: PostInput; created?: boolean; allTags?: string[] }) {
  const [state, action] = useActionState(savePost, undefined);
  useResultToast(state, created);

  const [title, setTitle] = useState(post.title);
  const [slug, setSlug] = useState(post.slug);
  // Follow the title until the slug is edited by hand (also on existing posts whose slug still matches).
  const [slugLocked, setSlugLocked] = useState(Boolean(post.slug) && post.slug !== slugify(post.title));
  const [excerpt, setExcerpt] = useState(post.excerpt);
  const [tagList, setTagList] = useState<string[]>(post.tags);
  const [coverUrl, setCoverUrl] = useState(post.coverUrl ?? "");
  const [content, setContent] = useState(post.content);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [aiOpen, setAiOpen] = useState(!post.id && !post.content);
  const words = content.trim() ? content.trim().split(/\s+/).length : 0;

  const applyDraft = (d?: { title: string; slug: string; excerpt: string; tags: string[]; content: string }) => {
    if (!d) return;
    if (content.trim() && !confirm("Replace the current title, excerpt, tags and content with the AI draft?")) return;
    setTitle(d.title);
    setSlug(d.slug);
    setSlugLocked(false);
    setExcerpt(d.excerpt);
    setTagList(d.tags);
    setContent(d.content);
    setTab("preview");
    setAiOpen(false);
  };

  return (
    <form action={action} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      {post.id && <input type="hidden" name="id" value={post.id} />}

      <div className="min-w-0 space-y-5">
        {aiOpen ? (
          <AiWriter onDraft={applyDraft} onClose={() => setAiOpen(false)} />
        ) : (
          <button
            type="button"
            onClick={() => setAiOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-volt/40 bg-volt/10 px-3.5 py-2 text-sm text-volt transition hover:bg-volt hover:text-ink"
          >
            <Sparkles className="size-4" /> Write with AI
          </button>
        )}

        <input
          name="title"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (!slugLocked) setSlug(slugify(e.target.value));
          }}
          placeholder="Post title"
          required
          maxLength={200}
          className="w-full bg-transparent text-3xl font-medium tracking-tight outline-none placeholder:text-dim/50 sm:text-4xl"
        />
        <div className="flex min-w-0 items-center gap-2 text-sm text-dim">
          <span className="shrink-0 font-mono">/blog/</span>
          <input
            name="slug"
            value={slug}
            onChange={(e) => {
              setSlugLocked(true);
              setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
            }}
            onBlur={() => setSlug((s) => slugify(s))}
            placeholder="generated-from-title"
            className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 font-mono text-paper outline-none focus:border-line"
          />
          <button
            type="button"
            onClick={() => {
              setSlug(slugify(title));
              setSlugLocked(false);
            }}
            title="Regenerate from title"
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-dim hover:bg-ink-3 hover:text-paper"
          >
            <RefreshCw className="size-3.5" /> From title
          </button>
        </div>

        <Field label="Excerpt" hint="A short 1–2 sentence summary (not tags) — shown under the title on the blog and in link previews.">
          <textarea name="excerpt" value={excerpt} onChange={(e) => setExcerpt(e.target.value)} rows={2} maxLength={500} className={inputCls} />
        </Field>

        <div className="min-w-0 overflow-hidden rounded-xl border border-line">
          <div className="flex items-center justify-between border-b border-line bg-ink-2 px-2">
            <div className="flex">
              {(["write", "preview"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`px-3 py-2.5 text-sm capitalize transition ${tab === t ? "text-paper shadow-[inset_0_-2px_0_var(--volt)]" : "text-dim hover:text-paper"}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <span className="pr-2 font-mono text-xs text-dim">
              {words} words · {Math.max(1, Math.round(words / 220))} min read
            </span>
          </div>
          <textarea
            name="content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={24}
            placeholder={"Write in Markdown…\n\n## A heading\n\nSome **bold** text, a [link](https://…), lists, `code` and more."}
            className={`w-full resize-y bg-ink p-4 font-mono text-sm leading-relaxed outline-none ${tab === "write" ? "block" : "hidden"}`}
          />
          {tab === "preview" && (
            <ArticlePreview title={title} excerpt={excerpt} tags={tagList} coverUrl={coverUrl} content={content} date={post.publishedAt ?? new Date()} />
          )}
        </div>
        <p className="text-xs text-dim">
          Markdown: <code>## Heading</code> · <code>**bold**</code> · <code>- list</code> · <code>[text](url)</code> · <code>![alt](image-url)</code> ·{" "}
          <code>```code```</code> · <code>&gt; quote</code>
        </p>
      </div>

      <aside className="min-w-0 space-y-5 xl:sticky xl:top-6 xl:self-start">
        <div className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
          <Toggle name="published" defaultChecked={post.published} label="Published" />
          <p className="text-xs text-dim">Drafts are only visible here in the admin.</p>
          <div className="flex flex-wrap gap-2">
            <SaveButton label={post.id ? "Save changes" : "Create post"} />
            {post.id && post.published && (
              <Link
                href={`/blog/${post.slug}`}
                target="_blank"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm transition hover:border-paper/40"
              >
                View <ExternalLink className="size-3.5" />
              </Link>
            )}
          </div>
        </div>
        <div className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
          <ImageField name="coverUrl" label="Cover image" defaultValue={post.coverUrl} folder="blog" onChange={setCoverUrl} />
          <div className="space-y-1.5">
            <span className="text-xs font-medium tracking-wide text-paper/80">Tags</span>
            <TagInput name="tags" value={tagList} onChange={setTagList} suggestions={allTags} />
          </div>
        </div>
      </aside>
    </form>
  );
}
