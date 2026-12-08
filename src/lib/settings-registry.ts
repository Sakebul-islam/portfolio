/**
 * Every setting the admin can edit. Shared by the server (storage) and the Settings page (form UI).
 * `secret` values are encrypted at rest and never sent to the browser.
 * `env` names the .env variable used as a fallback when nothing is saved in the admin.
 */
export type SettingDef = {
  key: string;
  label: string;
  group: "profile" | "social" | "status" | "features" | "seo" | "ai" | "email" | "media" | "linkedin" | "neon" | "knowledge";
  type?: "text" | "email" | "url" | "tel" | "toggle" | "select" | "textarea";
  options?: string[];
  secret?: boolean;
  env?: string;
  default?: string;
  hint?: string;
  placeholder?: string;
  public?: boolean; // safe to render on the public site
  max?: number; // longest accepted value (default 2000 characters)
};

export const SETTINGS: SettingDef[] = [
  // Profile
  { key: "profile.name", label: "Full name", group: "profile", default: "Sakebul Islam", public: true },
  { key: "profile.role", label: "Role / headline", group: "profile", default: "Full-Stack Developer (React, Next.js & Node.js)", public: true },
  { key: "profile.email", label: "Public email", group: "profile", type: "email", default: "mdsakebul66@gmail.com", public: true },
  { key: "profile.phone", label: "Phone", group: "profile", type: "tel", default: "+880 1797-969040", public: true },
  { key: "profile.location", label: "Location", group: "profile", default: "Dhaka, Bangladesh", public: true },
  { key: "profile.employerUrl", label: "Employer website", group: "profile", type: "url", default: "https://www.unlocklive.com", public: true, hint: "Your current company's website — connects you to it in Google's Knowledge Graph." },
  { key: "profile.resume", label: "Resume link", group: "profile", type: "url", default: "https://drive.google.com/uc?export=download&id=1Zq_V83n_2IKy0IfZoZFVrqtY6DkHIyP9", public: true },

  // Social
  { key: "social.github", label: "GitHub", group: "social", type: "url", default: "https://github.com/Sakebul-islam", public: true },
  { key: "social.linkedin", label: "LinkedIn", group: "social", type: "url", default: "https://www.linkedin.com/in/sakebul-islam/", public: true },
  { key: "social.facebook", label: "Facebook", group: "social", type: "url", default: "https://www.facebook.com/Sakebul66/", public: true },
  { key: "social.x", label: "X (Twitter)", group: "social", type: "url", default: "", public: true, placeholder: "https://x.com/…" },
  { key: "social.instagram", label: "Instagram", group: "social", type: "url", default: "", public: true, placeholder: "https://instagram.com/…" },
  { key: "social.youtube", label: "YouTube", group: "social", type: "url", default: "", public: true, placeholder: "https://youtube.com/@…" },
  {
    key: "social.other",
    label: "Other profile links",
    group: "social",
    type: "textarea",
    default: "",
    public: true,
    placeholder: "One per line — e.g. https://dev.to/…, https://stackoverflow.com/users/…, https://medium.com/@…",
    hint: "Every profile that is really you (and ideally links back to this site). Google uses these to recognise you as one person — the basis for a Knowledge Panel. Not shown on the page.",
  },

  // Availability
  { key: "status.available", label: "Show “available” badge", group: "status", type: "toggle", default: "true", public: true },
  { key: "status.text", label: "Badge text", group: "status", default: "Available for new opportunities", public: true },

  // Site features
  { key: "feature.chat", label: "AI chat assistant", group: "features", type: "toggle", default: "true", public: true, hint: "The “Ask my AI” button and pop-up." },
  { key: "feature.preloader", label: "Intro loader", group: "features", type: "toggle", default: "true", public: true, hint: "The 0→100 counter on first visit." },
  { key: "feature.timeTab", label: "Local-time tab", group: "features", type: "toggle", default: "true", public: true, hint: "The clock tab on the right edge." },
  { key: "feature.contactForm", label: "Contact form", group: "features", type: "toggle", default: "true", public: true, hint: "When off, only your email/phone are shown." },

  // SEO
  { key: "seo.siteUrl", label: "Site URL", group: "seo", type: "url", default: "https://sakebul.com", public: true, hint: "Your live domain — used for canonical links, sitemap and share images." },
  { key: "seo.title", label: "Site title", group: "seo", default: "Sakebul Islam — Full-Stack Developer in Dhaka", public: true, hint: "Shown in Google results and browser tabs (≈ 50–60 characters)." },
  { key: "seo.description", label: "Meta description", group: "seo", type: "textarea", default: "Sakebul Islam is a full-stack developer from Dhaka, Bangladesh: React, Next.js and TypeScript on the front, Node.js, Express and PostgreSQL on the back. Mid-level Frontend Developer at Unlocklive IT Limited.", public: true, hint: "≈ 140–160 characters. Used by Google and AI assistants." },
  { key: "seo.keywords", label: "Keywords", group: "seo", default: "Sakebul Islam, full-stack developer, full-stack developer Bangladesh, React developer, Next.js developer, Node.js developer, PostgreSQL, Prisma ORM, web developer Dhaka, portfolio", public: true, hint: "Comma-separated." },
  { key: "seo.googleVerification", label: "Google Search Console code", group: "seo", public: true, placeholder: "content value of the google-site-verification meta tag" },
  { key: "seo.bingVerification", label: "Bing Webmaster code", group: "seo", public: true, placeholder: "content value of the msvalidate.01 meta tag" },
  {
    key: "seo.bingApiKey",
    label: "Bing Webmaster API key",
    group: "seo",
    secret: true,
    placeholder: "From Bing Webmaster Tools → Settings → API access",
    hint: "Optional. Lets the site submit new and edited posts to Bing (which also feeds DuckDuckGo, Yahoo, ChatGPT search and Copilot) and resubmit pages Bing hasn't crawled yet, once a day.",
  },
  {
    key: "seo.googleServiceAccount",
    label: "Google service account key (JSON)",
    group: "seo",
    type: "textarea",
    secret: true,
    max: 6000,
    placeholder: "Paste the whole downloaded .json key file",
    hint: "Optional. Lets the site resubmit your sitemap to Google Search Console every time a post goes live. Add the service account's email as a user (Full) of your Search Console property.",
  },

  // AI (Gemini)
  { key: "ai.geminiKey", label: "Gemini API key", group: "ai", secret: true, env: "PORTFOLIO_GEMINI_API_KEY", hint: "From aistudio.google.com/apikey" },
  { key: "ai.model", label: "Gemini model", group: "ai", env: "GEMINI_MODEL", default: "gemini-3.5-flash-lite", placeholder: "gemini-3.5-flash-lite", hint: "Tried first. Falls back to 3.1-flash-lite → 3.5-flash → 3.6-flash → 3.7-flash → 3.8-flash; a model that's busy or slow to start is tried last for a few minutes, and if Google has every model overloaded the chain is retried twice more. Flash-lite is the fastest (≈1 s)." },

  // Email (Gmail SMTP)
  { key: "email.gmailUser", label: "Gmail address", group: "email", type: "email", env: "GMAIL_USER" },
  { key: "email.gmailAppPassword", label: "Gmail app password", group: "email", secret: true, env: "GMAIL_APP_PASSWORD", hint: "16-character App Password from myaccount.google.com/apppasswords" },
  { key: "email.contactTo", label: "Deliver messages to", group: "email", type: "email", env: "CONTACT_TO", hint: "Defaults to your public email." },
  // Domain mailbox (e.g. Zoho Mail on sakebul.com) — used for replies from Admin → Inbox. Optional.
  {
    key: "email.replyFrom",
    label: "Reply from (your domain address)",
    group: "email",
    type: "email",
    env: "REPLY_FROM",
    placeholder: "hello@sakebul.com",
    hint: "Replies from Admin → Inbox show this address. Without the SMTP login below they're sent through Gmail with this as the reply-to address.",
  },
  { key: "email.smtpHost", label: "Domain SMTP server", group: "email", env: "SMTP_HOST", default: "smtp.zoho.com", hint: "Zoho Mail: smtp.zoho.com (or smtp.zoho.eu / smtp.zoho.in, matching your Zoho account's region)." },
  { key: "email.smtpPort", label: "Domain SMTP port", group: "email", env: "SMTP_PORT", default: "465", hint: "465 (SSL) or 587 (STARTTLS)." },
  { key: "email.smtpUser", label: "Domain SMTP username", group: "email", type: "email", env: "SMTP_USER", placeholder: "hello@sakebul.com", hint: "Usually the full mailbox address." },
  {
    key: "email.smtpPassword",
    label: "Domain SMTP app password",
    group: "email",
    secret: true,
    env: "SMTP_PASSWORD",
    hint: "Zoho Mail → Settings → Security → App passwords → generate one for “sakebul.com”. Leave empty to send replies through Gmail.",
  },

  // AI knowledge (edited on Admin → AI knowledge, not on the Settings page)
  { key: "ai.knowledge", label: "About me (for the AI)", group: "knowledge", type: "textarea" },
  { key: "ai.github", label: "GitHub knowledge", group: "knowledge", type: "textarea" },
  { key: "ai.githubAt", label: "GitHub refreshed at", group: "knowledge" },
  { key: "ai.sources", label: "Web sources (JSON)", group: "knowledge", type: "textarea" },

  // Media (Cloudinary)
  { key: "media.cloudName", label: "Cloudinary cloud name", group: "media", env: "CLOUDINARY_CLOUD_NAME" },
  { key: "media.apiKey", label: "Cloudinary API key", group: "media", secret: true, env: "CLOUDINARY_API_KEY" },
  { key: "media.apiSecret", label: "Cloudinary API secret", group: "media", secret: true, env: "CLOUDINARY_API_SECRET" },

  // LinkedIn (auto-share new auto-blog posts on your profile)
  { key: "linkedin.clientId", label: "LinkedIn app Client ID", group: "linkedin", max: 100, hint: "From your app at linkedin.com/developers → Auth. The app needs the “Share on LinkedIn” and “Sign In with LinkedIn using OpenID Connect” products." },
  { key: "linkedin.clientSecret", label: "LinkedIn app Client Secret", group: "linkedin", secret: true, max: 200 },
  { key: "linkedin.reminderEmail", label: "Reconnect reminder email", group: "linkedin", type: "email", default: "mdsakebul66@gmail.com", max: 200, hint: "Gets an email a day before the 60-day LinkedIn connection runs out, so auto-sharing never stops by surprise." },
  { key: "linkedin.hashtags", label: "Hashtags on every post", group: "linkedin", default: "SakebulIslam, sakebulcom", max: 200, hint: "Comma-separated, without #. Added to every LinkedIn post after the topic hashtags." },

  // Neon (the database host) — read-only usage and project details for Admin → Neon database
  { key: "neon.apiKey", label: "Neon API key", group: "neon", secret: true, env: "NEON_API_KEY", max: 200, hint: "Create one at console.neon.tech → Account settings → API keys. Used only to read usage and project details." },
  { key: "neon.projectId", label: "Neon project ID", group: "neon", max: 80, placeholder: "Found automatically from the database link", hint: "Optional. Leave empty and the site finds the project that matches DATABASE_URL." },
];

export const SETTINGS_BY_KEY = Object.fromEntries(SETTINGS.map((s) => [s.key, s])) as Record<string, SettingDef>;

export const GROUPS: { id: SettingDef["group"]; title: string; description: string }[] = [
  { id: "profile", title: "Profile", description: "Shown across the site, in the AI assistant and on the contact page." },
  { id: "social", title: "Social links", description: "Leave empty to hide a network." },
  { id: "status", title: "Availability", description: "The pulsing badge in the hero." },
  { id: "features", title: "Site features", description: "Turn parts of the public site on or off." },
  { id: "seo", title: "SEO & search", description: "How you appear on Google, Bing and in AI assistants like ChatGPT, Claude and Perplexity." },
  { id: "ai", title: "AI assistant (Google Gemini)", description: "Powers the chat and the AI blog writer." },
  { id: "email", title: "Email", description: "Gmail sends contact-form notifications; your domain mailbox (optional) sends inbox replies from your own address." },
  { id: "media", title: "Image uploads (Cloudinary)", description: "All uploads are stored in the “portfolio” folder." },
  { id: "neon", title: "Neon database", description: "Lets Admin → Neon database show this month's data transfer, compute and storage straight from Neon." },
  { id: "linkedin", title: "LinkedIn", description: "Shares each new auto-blog post on your LinkedIn profile. Save the app keys here, then connect your profile in Admin → Auto-blog." },
];
