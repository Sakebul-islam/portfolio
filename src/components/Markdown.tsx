import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Renders blog Markdown (GitHub-flavored). Raw HTML is ignored for safety. */
export default function Markdown({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div
      className={`prose prose-invert max-w-none break-words prose-pre:max-w-full prose-pre:overflow-x-auto prose-code:break-words prose-a:break-words prose-headings:font-medium prose-headings:tracking-tight prose-h2:mt-12 prose-h2:text-3xl prose-h3:text-2xl prose-p:leading-relaxed prose-p:text-paper/85 prose-a:text-volt prose-a:no-underline hover:prose-a:underline prose-strong:text-paper prose-code:rounded prose-code:bg-ink-3 prose-code:px-1.5 prose-code:py-0.5 prose-code:font-normal prose-code:before:content-none prose-code:after:content-none prose-pre:border prose-pre:border-line prose-pre:bg-ink-2 prose-blockquote:border-l-volt prose-blockquote:text-paper/70 prose-li:marker:text-volt prose-img:rounded-2xl prose-hr:border-line ${className}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href = "", children, ...rest }) => {
            const external = /^https?:\/\//.test(href);
            // Links to other pages of this site navigate client-side (no full reload).
            if (href.startsWith("/") && !href.startsWith("//"))
              return (
                <Link href={href} {...rest}>
                  {children}
                </Link>
              );
            return (
              <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...rest}>
                {children}
              </a>
            );
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
