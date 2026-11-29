import { ImageResponse } from "next/og";
import { fetchCloudinaryImage } from "@/lib/safe-image";
import { getPostBySlug, getPublishedPosts } from "@/lib/content";

/**
 * The share image for a blog post (og:image / twitter:image), i.e. what LinkedIn, X, Facebook and chat apps
 * show when the link is pasted. It is the post's COVER (cropped to 1200×630), so a pasted link looks the same
 * as the auto-blog's LinkedIn post, which uses the cover too. Posts without a cover, or a cover that can't be
 * loaded, get the branded text card (title, tags, date).
 *
 * This file is file-based metadata, so it takes priority over any images set in the page's generateMetadata.
 */
export const alt = "Blog post by Sakebul Islam";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The cover as a 1200×630 JPEG data URL (Cloudinary crops and converts; WebP isn't supported by next/og). */
async function coverDataUrl(coverUrl: string | null | undefined) {
  if (!coverUrl) return null;
  const url = /res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(coverUrl)
    ? coverUrl.replace("/image/upload/", `/image/upload/f_jpg,w_${size.width},h_${size.height},c_fill,q_auto/`)
    : coverUrl;
  try {
    // Only our own Cloudinary images, no redirects, at most 5 MB (anything else → the text card).
    const img = await fetchCloudinaryImage(url, { maxBytes: 5 * 1024 * 1024, timeoutMs: 10_000, types: /^image\/(jpeg|png)$/ });
    return img ? `data:${img.type};base64,${img.bytes.toString("base64")}` : null;
  } catch {
    return null;
  }
}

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

  const cover = await coverDataUrl(post?.coverUrl);
  if (cover) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", background: "#0a0a0b" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- next/og renders plain <img> only */}
          <img src={cover} alt="" width={size.width} height={size.height} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      ),
      size,
    );
  }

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
