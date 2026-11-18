import { ImageResponse } from "next/og";
import { getPostBySlug, getPublishedPosts } from "@/lib/content";

// Branded share card for every blog post (title, tags, date).
export const alt = "Blog post by Sakebul Islam";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export async function generateStaticParams() {
  const posts = await getPublishedPosts();
  return posts.length ? posts.map((p) => ({ slug: p.slug })) : [{ slug: "__placeholder__" }];
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  const title = post?.title ?? "Sakebul Islam — Blog";
  const date = post ? new Date(post.publishedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "";
  const fontSize = title.length > 70 ? 56 : title.length > 40 ? 68 : 80;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0a0a0b", color: "#f4f3ee", padding: 72, position: "relative" }}>
        <div style={{ position: "absolute", top: -220, right: -160, width: 720, height: 720, borderRadius: 9999, background: "radial-gradient(circle, rgba(212,255,63,.25), rgba(212,255,63,0) 65%)", display: "flex" }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ width: 56, height: 56, borderRadius: 16, background: "#d4ff3f", color: "#0a0a0b", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 800 }}>SI</div>
            <div style={{ display: "flex", fontSize: 28 }}>Sakebul Islam · Blog</div>
          </div>
          {date && <div style={{ display: "flex", fontSize: 26, color: "#8b8b91" }}>{date}</div>}
        </div>

        <div style={{ display: "flex", fontSize, fontWeight: 700, lineHeight: 1.08, letterSpacing: -2, maxWidth: 1050 }}>{title}</div>

        <div style={{ display: "flex", gap: 12 }}>
          {(post?.tags ?? []).slice(0, 4).map((t) => (
            <div key={t} style={{ display: "flex", padding: "8px 20px", borderRadius: 999, background: "rgba(212,255,63,.12)", color: "#d4ff3f", fontSize: 24 }}>
              {t}
            </div>
          ))}
          {post && <div style={{ display: "flex", padding: "8px 20px", fontSize: 24, color: "#8b8b91" }}>{post.readingMinutes} min read</div>}
        </div>
      </div>
    ),
    size,
  );
}
