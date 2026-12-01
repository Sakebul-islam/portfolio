import type { MetadataRoute } from "next";
import { getSeo } from "@/lib/seo";

/**
 * Search engines AND AI assistants are explicitly welcome (so ChatGPT, Claude, Perplexity,
 * Gemini, Copilot … can learn about and cite this site). Only the APIs are off-limits here.
 */
const AI_CRAWLERS = [
  "GPTBot", // OpenAI (training)
  "OAI-SearchBot", // ChatGPT search
  "ChatGPT-User", // ChatGPT browsing on a user's behalf
  "ClaudeBot", // Anthropic
  "Claude-SearchBot",
  "Claude-User",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended", // Gemini / Vertex AI
  "Applebot-Extended", // Apple Intelligence
  "Bingbot", // also powers Microsoft Copilot
  "CCBot", // Common Crawl (used by many LLMs)
  "meta-externalagent", // Meta AI
  "Amazonbot",
  "DuckAssistBot",
  "cohere-ai",
  "YouBot",
  "MistralAI-User",
  "Google-CloudVertexBot", // Google Vertex AI agents
  "Gemini-Deep-Research",
  "Applebot", // Siri / Spotlight / Safari suggestions
  "DuckDuckBot", // DuckDuckGo
  "Bytespider", // ByteDance (Doubao AI)
  "PetalBot", // Huawei Petal Search
  "Diffbot", // knowledge graph used by AI tools
  "Timpibot",
];

/** Classic search engines, named explicitly (the "*" rule already allows them). */
const SEARCH_ENGINES = ["Googlebot", "YandexBot", "Baiduspider", "Yeti" /* Naver */, "SeznamBot", "Sogou web spider", "MojeekBot", "Qwantbot"];

export default async function robots(): Promise<MetadataRoute.Robots> {
  const { siteUrl } = await getSeo();
  // The admin area is NOT listed here on purpose (robots.txt is public — it would point attackers to it).
  // It is kept out of search engines with noindex headers/meta instead.
  const disallow = ["/api/"];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: AI_CRAWLERS, allow: ["/", "/llms.txt", "/llms-full.txt"], disallow },
      { userAgent: SEARCH_ENGINES, allow: "/", disallow },
    ],
    // The RSS feed doubles as a sitemap of the newest posts (Google and Bing both read RSS sitemaps).
    sitemap: [`${siteUrl}/sitemap.xml`, `${siteUrl}/blog/feed.xml`],
    host: siteUrl,
  };
}
