import "server-only";
import { generateGemini } from "@/lib/gemini";
import { extractTakeaways } from "@/lib/post-seo";
import { getSetting } from "@/lib/settings";
import { shareArticleOnLinkedin } from "@/lib/linkedin";

type PostLike = { title: string; slug: string; excerpt: string; content: string; tags: string[]; coverUrl: string | null };

export type LinkedinDraft = { text: string; hashtags: string[]; url: string; title: string; description: string; imageUrl: string | null };

/** Plain text of the article (no Markdown, no Sources / photo credits) for the writer. */
function articleText(md: string) {
  const body = md.replace(/\r\n?/g, "\n").split(/^##\s+Sources?\b/im)[0];
  return body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>#]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 9000);
}

/** Cloudinary covers → a 1200×627 JPG (LinkedIn's link-card size; it doesn't take WebP). */
function cardImage(url: string | null) {
  if (!url) return null;
  return /res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(url) ? url.replace("/image/upload/", "/image/upload/f_jpg,w_1200,h_627,c_fill,q_auto/") : url;
}

const BANNED = /\b(delve|game[- ]?changer|revolutioni[sz]|unleash|excited to share|thrilled|in today's fast[- ]paced|landscape|elevate|buckle up|let's dive|deep dive)\b/i;

/** Tidies the AI's wording so the post reads like a person wrote it. */
const human = (s: string) =>
  s
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s*–\s*/g, " to ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();

/**
 * Writes the LinkedIn post for a blog post, in the same shape as the hand-written GLM-5.4 post:
 *   a one-line hook · 2–3 sentences on what happened · "What stood out to me as a full-stack developer:" with
 *   3–4 • bullets · "My take: …" · "I wrote up …:" + the post link · topic hashtags + your fixed hashtags.
 * Facts only from the article. Falls back to a plain version built from the post if Gemini is unavailable.
 */
export async function writeLinkedinPost(post: PostLike): Promise<LinkedinDraft> {
  const siteUrl = (await getSetting("seo.siteUrl")) || "https://sakebul.com";
  const url = `${siteUrl.replace(/\/$/, "")}/blog/${post.slug}`;
  const fixed = (await getSetting("linkedin.hashtags"))
    .split(/[,\s]+/)
    .map((t) => t.replace(/^#/, "").trim())
    .filter(Boolean);

  let parts: { hook: string; summary: string; points: string[]; take: string; cta: string; hashtags: string[] } | null = null;
  try {
    const apiKey = await getSetting("ai.geminiKey");
    if (!apiKey) throw new Error("no Gemini key");
    const { text } = await generateGemini({
      apiKey,
      contents: `BLOG POST TITLE: ${post.title}\nSUMMARY: ${post.excerpt}\nTAGS: ${post.tags.join(", ")}\n\nARTICLE:\n${articleText(post.content)}`,
      config: {
        temperature: 0.6,
        maxOutputTokens: 1200,
        responseMimeType: "application/json",
        systemInstruction: `You write a LinkedIn post for Sakebul Islam, a full-stack developer (React, Next.js, Node.js) in Dhaka, sharing his new blog post. It must read like Sakebul wrote it himself: first person, plain everyday words, short sentences, calm and specific, a clear personal opinion. Never sound like AI or marketing.

Rules:
- Facts ONLY from the article. Keep numbers, names and dates exactly as written. Never invent anything.
- Use contractions like a person talking (I'm, it's, there's, I'd, don't).
- No emoji. No em dashes. No exclamation marks. No questions to the reader. No "excited to share", "game-changer", "delve", "unleash", "landscape", "elevate", "deep dive".
- Don't mention that it is a blog post until the cta.

Return ONLY JSON:
{
 "hook": "one line, the most interesting fact or angle (max 120 chars)",
 "summary": "2-3 short sentences: what happened and why it matters, in plain words",
 "points": ["3-4 bullets, each 1-2 short sentences, concrete facts or practical effects for developers"],
 "take": "1-2 sentences, Sakebul's honest opinion or advice (without the words 'My take')",
 "cta": "one short line that introduces the link, ending with a colon, e.g. 'I wrote up what changed and how to try it:'",
 "hashtags": ["2-3 topic hashtags without #, CamelCase, e.g. NextJS, WebDevelopment"]
}`,
      },
      firstTokenMs: 10_000,
      totalMs: 25_000, // the publish step also announces, posts and emails within one server request
    });
    const raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "")) as Record<string, unknown>;
    const points = (Array.isArray(raw.points) ? raw.points : []).map((p) => human(String(p))).filter(Boolean).slice(0, 4);
    parts = {
      hook: human(String(raw.hook ?? "")),
      summary: human(String(raw.summary ?? "")),
      points,
      take: human(String(raw.take ?? "")).replace(/^my take:\s*/i, ""),
      cta: human(String(raw.cta ?? "")),
      hashtags: (Array.isArray(raw.hashtags) ? raw.hashtags : []).map(String).slice(0, 3),
    };
    const all = Object.values(parts).flat().join(" ");
    if (!parts.hook || !parts.summary || points.length < 2 || BANNED.test(all) || /https?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|dev|app|co|xyz|me|info|link|ly|gg|sh|site|online|top)\/\S/i.test(all)) parts = null; // off-style or a link LinkedIn would auto-link (bare domains too) → plain version
  } catch {
    parts = null;
  }

  const cta = parts?.cta ? (parts.cta.endsWith(":") ? parts.cta : `${parts.cta.replace(/[.!]$/, "")}:`) : "I wrote up the details here:";
  const text = parts
    ? [
        parts.hook,
        parts.summary,
        `What stood out to me as a full-stack developer:\n\n${parts.points.map((p) => `• ${p}`).join("\n")}`,
        parts.take ? `My take: ${/^I\b|^[A-Z]{2}|^[A-Z][a-z]*[A-Z.]/.test(parts.take) ? parts.take : parts.take.charAt(0).toLowerCase() + parts.take.slice(1)}` : "",
        `${cta}\n${url}`,
      ]
        .filter(Boolean)
        .join("\n\n")
    : fallbackText(post, `${cta}\n${url}`);

  const topic = parts?.hashtags.length ? parts.hashtags : post.tags.slice(0, 3).map((t) => t.replace(/[^\p{L}\p{N}]+(.)?/gu, (_, c: string | undefined) => (c ? c.toUpperCase() : "")));
  const hashtags = [...new Set([...topic, ...fixed].map((t) => t.replace(/^#/, "")).filter(Boolean))];
  return { text, hashtags, url, title: post.title, description: post.excerpt, imageUrl: cardImage(post.coverUrl) };
}

/**
 * Gemini busy or off-style: the same shape, built from the post itself — its summary, then its own
 * "Key takeaways" bullets (every post has them), then the link.
 */
function fallbackText(post: PostLike, link: string) {
  const points = extractTakeaways(post.content.replace(/\r\n?/g, "\n"))
    .map(human)
    .filter((p) => p.length <= 260)
    .slice(0, 4);
  return [
    human(post.excerpt) || post.title,
    points.length >= 2 ? `What stood out to me as a full-stack developer:\n\n${points.map((p) => `• ${p}`).join("\n")}` : "",
    link,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Writes and publishes the LinkedIn post for a blog post. */
export async function sharePostOnLinkedin(post: PostLike) {
  const draft = await writeLinkedinPost(post);
  const res = await shareArticleOnLinkedin(draft);
  return { ...res, draft };
}
