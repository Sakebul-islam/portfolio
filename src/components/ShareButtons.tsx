"use client";
import toast from "react-hot-toast";
import { Link2 } from "lucide-react";
import { SiFacebook, SiX } from "react-icons/si";

const SITE = "https://sakebul.com";

export default function ShareButtons({ title, path }: { title: string; path: string }) {
  const url = `${SITE}${path}`;
  const btn = "grid size-9 place-items-center rounded-full border border-line text-dim transition hover:border-volt/50 hover:text-volt";
  return (
    <div className="flex items-center gap-2">
      <span className="mr-1 text-xs text-dim">Share</span>
      <a className={btn} aria-label="Share on X" target="_blank" rel="noopener noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`}>
        <SiX aria-hidden className="size-3.5" />
      </a>
      <a className={btn} aria-label="Share on LinkedIn" target="_blank" rel="noopener noreferrer" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}>
        <span className="text-[0.7rem] font-bold">in</span>
      </a>
      <a className={btn} aria-label="Share on Facebook" target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}>
        <SiFacebook aria-hidden className="size-3.5" />
      </a>
      <button
        className={btn}
        aria-label="Copy link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            toast.success("Link copied");
          } catch {
            toast.error("Couldn't copy the link");
          }
        }}
      >
        <Link2 className="size-4" />
      </button>
    </div>
  );
}
