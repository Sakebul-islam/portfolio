"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { BrainCircuit, Check, LoaderCircle, MessageCircleQuestion, X } from "lucide-react";
import Pager, { usePaged } from "@/components/admin/Pager";
import { addQuestionToKnowledge, dismissChatLog } from "@/app/admin/ai-insights-actions";

export type UnansweredItem = { id: string; question: string; reply: string; when: string; ago: string; inKnowledge: boolean };

/** Questions the assistant deflected or failed on — turn them into knowledge TODOs, or dismiss them. */
export default function UnansweredList({ items }: { items: UnansweredItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [, startTransition] = useTransition();
  const visible = items.filter((i) => !gone.has(i.id));
  const paged = usePaged(visible, 10);

  function addToKnowledge(id: string) {
    setBusy(id);
    startTransition(async () => {
      const r = await addQuestionToKnowledge(id);
      setBusy(null);
      if (r.error) return void toast.error(r.error);
      setAdded((s) => new Set(s).add(id));
      toast.success(
        (t) => (
          <span className="text-sm">
            {r.already ? "Already in your AI knowledge. " : "Added as a TODO to your AI knowledge. "}
            <Link href="/admin/knowledge" onClick={() => toast.dismiss(t.id)} className="font-medium underline underline-offset-2">
              Write the answer
            </Link>
          </span>
        ),
        { duration: 6000 },
      );
    });
  }

  async function dismiss(id: string) {
    const ok = await confirmDialog({
      title: "Dismiss this question?",
      message: "It's deleted from the unanswered list. This can't be undone.",
      confirmLabel: "Dismiss",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(id);
    startTransition(async () => {
      const r = await dismissChatLog(id);
      setBusy(null);
      if (r.error) return void toast.error(r.error);
      setGone((s) => new Set(s).add(id));
      router.refresh();
    });
  }

  if (!visible.length) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-dashed border-line px-4 py-6 text-sm text-dim">
        <Check className="size-4 text-ok" /> Every question in this period was answered.
      </p>
    );
  }

  return (
    <>
    <ul className="divide-y divide-line">
      {paged.rows.map((q) => {
        const inKnowledge = q.inKnowledge || added.has(q.id);
        return (
          <li key={q.id} className="py-3">
            <div className="flex items-start gap-3">
              <MessageCircleQuestion className="mt-0.5 size-4 shrink-0 text-dim" />
              <div className="min-w-0 flex-1">
                <p className="text-sm break-words">{q.question}</p>
                <p className="mt-1 text-xs text-dim" title={q.when}>
                  {q.ago}
                  {q.reply ? "" : " · AI was unavailable"}
                </p>
                {q.reply && <p className="mt-1.5 line-clamp-2 text-xs text-dim/80 italic">“{q.reply}”</p>}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-2 pl-7">
              {inKnowledge ? (
                <Link
                  href="/admin/knowledge"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-ink-3 px-3 text-xs text-paper hover:border-paper/30"
                >
                  <Check className="size-3.5" /> Added. Write the answer
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={busy === q.id}
                  onClick={() => addToKnowledge(q.id)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-paper transition hover:border-paper/30 hover:text-paper disabled:opacity-60"
                >
                  {busy === q.id ? <LoaderCircle className="size-3.5 animate-spin" /> : <BrainCircuit className="size-3.5" />}
                  Add to AI knowledge
                </button>
              )}
              <button
                type="button"
                disabled={busy === q.id}
                onClick={() => dismiss(q.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs text-dim transition hover:bg-ink-3 hover:text-paper disabled:opacity-60"
              >
                <X className="size-3.5" /> Dismiss
              </button>
            </div>
          </li>
        );
      })}
    </ul>
    <Pager {...paged.pager} label="Unanswered questions pages" className="mt-3 border-t border-line pt-4" />
    </>
  );
}
