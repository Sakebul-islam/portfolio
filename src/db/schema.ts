import { sql } from "drizzle-orm";
import { boolean, index, integer, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

const emptyArray = sql`'{}'::text[]`;
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const posts = pgTable("posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: varchar("slug", { length: 160 }).notNull().unique(),
  title: text("title").notNull(),
  excerpt: text("excerpt").notNull().default(""),
  content: text("content").notNull().default(""),
  coverUrl: text("cover_url"),
  tags: text("tags").array().notNull().default(emptyArray),
  published: boolean("published").notNull().default(false),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  /** When this post was emailed to newsletter subscribers (null = not yet). */
  newsletterSentAt: timestamp("newsletter_sent_at", { withTimezone: true }),
  ...timestamps,
},
  (t) => [
    // The blog's list queries: published posts, newest first (paginated with LIMIT/OFFSET).
    index("posts_published_at_idx").on(t.published, t.publishedAt.desc()),
    // Tag filter (`tags @> ARRAY[tag]`).
    index("posts_tags_gin_idx").using("gin", t.tags),
  ],
);

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  title: text("title").notNull(),
  tag: text("tag").notNull().default(""),
  role: text("role").notNull().default(""),
  description: text("description").notNull().default(""),
  features: text("features").array().notNull().default(emptyArray),
  /** "What I learned" on this project, one point per item. */
  learned: text("learned").array().notNull().default(emptyArray),
  stack: text("stack").array().notNull().default(emptyArray),
  imageUrl: text("image_url").notNull().default(""),
  liveUrl: text("live_url").notNull().default(""),
  clientUrl: text("client_url").notNull().default(""),
  serverUrl: text("server_url").notNull().default(""),
  /** Live demo (e.g. a ThemeForest live preview) — shown as its own button when set. */
  previewUrl: text("preview_url").notNull().default(""),
  /** Markdown case study shown at /work/<slug> ("" = no case study page). */
  caseStudy: text("case_study").notNull().default(""),
  /** Marketplace sales (ThemeForest) — /work lists the best sellers first. 0 = none / not sold. */
  sales: integer("sales").notNull().default(0),
  accent: varchar("accent", { length: 20 }).notNull().default("#d4ff3f"),
  sortOrder: integer("sort_order").notNull().default(0),
  visible: boolean("visible").notNull().default(true),
  /** Shown in the home page's "Selected work" (max 5, ordered by sortOrder); every visible project is on /work. */
  featured: boolean("featured").notNull().default(false),
  ...timestamps,
});

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  company: text("company").notNull(),
  monogram: varchar("monogram", { length: 4 }).notNull().default(""),
  /** Company logo (a /path or https:// link); the monogram is shown when empty. */
  logo: text("logo").notNull().default(""),
  type: text("type").notNull().default("Full-time"),
  mode: text("mode").notNull().default("On-site"),
  location: text("location").notNull().default(""),
  /** ISO month "YYYY-MM" */
  start: varchar("start", { length: 7 }).notNull(),
  /** ISO month, or null while still in the role */
  end: varchar("end", { length: 7 }),
  summary: text("summary").notNull().default(""),
  highlights: text("highlights").array().notNull().default(emptyArray),
  stack: text("stack").array().notNull().default(emptyArray),
  /** Products worked on in this role: "Name" or "Name | https://link". */
  products: text("products").array().notNull().default(emptyArray),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export type PostRow = typeof posts.$inferSelect;
export type ProjectRow = typeof projects.$inferSelect;
export type JobRow = typeof jobs.$inferSelect;

/** Fixed-window rate limit counters (shared across all server instances). */
export const rateLimits = pgTable("rate_limits", {
  key: varchar("key", { length: 200 }).primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

/** Security audit trail for the admin panel. */
export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  event: varchar("event", { length: 40 }).notNull(), // login_ok | login_fail | login_locked | logout
  ok: boolean("ok").notNull().default(false),
  ip: varchar("ip", { length: 64 }).notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
  detail: text("detail").notNull().default(""),
});

/** Site settings & API keys managed from /admin/settings. Secret values are AES-256-GCM encrypted. */
export const settings = pgTable("settings", {
  key: varchar("key", { length: 80 }).primaryKey(),
  value: text("value").notNull(),
  encrypted: boolean("encrypted").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Auto-blog runs (one per scheduled day, plus manual "Run now" runs).
 * The pipeline advances one stage at a time, so each request stays short.
 */
export const autoblogRuns = pgTable("autoblog_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** "cron:2026-11-20" (one per day) or "manual:<uuid>" — unique, so a day never runs twice. */
  key: varchar("key", { length: 80 }).notNull().unique(),
  trigger: varchar("trigger", { length: 10 }).notNull().default("cron"), // cron | manual
  /** research → write → cover → ready → published | draft | failed | skipped */
  stage: varchar("stage", { length: 20 }).notNull().default("research"),
  /** For manual runs: publish as soon as it's ready instead of waiting for the publish time. */
  publishNow: boolean("publish_now").notNull().default(false),
  publishAt: timestamp("publish_at", { withTimezone: true }).notNull(),
  topic: text("topic").notNull().default(""),
  /** JSON: the picked story + the source articles used. */
  research: text("research").notNull().default(""),
  postId: uuid("post_id"),
  attempts: integer("attempts").notNull().default(0),
  error: text("error").notNull().default(""),
  log: text("log").notNull().default(""),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export type AutoblogRun = typeof autoblogRuns.$inferSelect;

/** Contact-form submissions (saved even if the email notification fails). */
export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  /** Query type chosen in the contact form (e.g. "freelance"). */
  type: varchar("type", { length: 30 }).notNull().default("general"),
  message: text("message").notNull(),
  ip: varchar("ip", { length: 64 }).notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
  emailed: boolean("emailed").notNull().default(false),
  read: boolean("read").notNull().default(false),
  /** Leads / CRM board: new | talking | proposal | won | lost */
  stage: varchar("stage", { length: 20 }).notNull().default("new"),
  notes: text("notes").notNull().default(""),
  followUpAt: timestamp("follow_up_at", { withTimezone: true }),
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Emails written on Admin → Send email (to anyone, from your own address), newest shown first. */
export const sentEmails = pgTable("sent_emails", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Comma-separated recipients. */
  to: text("to").notNull(),
  cc: text("cc").notNull().default(""),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  fromAddress: text("from_address").notNull().default(""),
  /** SMTP Message-ID. */
  emailId: text("email_id").notNull().default(""),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Replies sent from Admin → Inbox (one row per email sent), shown as a thread under the message. */
export const messageReplies = pgTable("message_replies", {
  id: uuid("id").primaryKey().defaultRandom(),
  messageId: uuid("message_id")
    .notNull()
    .references(() => messages.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  subject: text("subject").notNull().default(""),
  /** The address it was sent from (domain mailbox or Gmail). */
  fromAddress: text("from_address").notNull().default(""),
  /** SMTP Message-ID, so later replies can thread under it. */
  emailId: text("email_id").notNull().default(""),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ───────── Growth & monitoring features ───────── */

/**
 * Page views, without cookies. `ip` and the location are personal data: they are only shown in the admin and are
 * deleted with the row after 90 days. `visitor` is a daily-salted hash, used to count unique visitors.
 */
export const pageViews = pgTable(
  "page_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    path: varchar("path", { length: 300 }).notNull(),
    referrer: varchar("referrer", { length: 200 }).notNull().default(""), // host only
    source: varchar("source", { length: 20 }).notNull().default("direct"), // search | ai | social | dev | referral | email | direct
    country: varchar("country", { length: 2 }).notNull().default(""),
    device: varchar("device", { length: 10 }).notNull().default("desktop"), // mobile | tablet | desktop
    visitor: varchar("visitor", { length: 32 }).notNull(),
    /** Empty ("") for views recorded before these were collected, or when the host doesn't know. */
    ip: varchar("ip", { length: 64 }).notNull().default(""), // IPv6 as its /64 network
    city: varchar("city", { length: 100 }).notNull().default(""),
    region: varchar("region", { length: 100 }).notNull().default(""),
    browser: varchar("browser", { length: 40 }).notNull().default(""),
    os: varchar("os", { length: 40 }).notNull().default(""),
    language: varchar("language", { length: 20 }).notNull().default(""), // e.g. en-GB
    screen: varchar("screen", { length: 12 }).notNull().default(""), // e.g. 1920x1080
    campaign: varchar("campaign", { length: 60 }).notNull().default(""), // utm_campaign
    /** Engagement, reported when the reader leaves: time the page was actually visible, and deepest scroll (%). */
    durationMs: integer("duration_ms").notNull().default(0),
    scroll: integer("scroll").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("page_views_created_idx").on(t.createdAt), index("page_views_path_idx").on(t.path)],
);

/** Newsletter subscribers (single opt-in: active as soon as they sign up). */
export const subscribers = pgTable("subscribers", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 254 }).notNull().unique(),
  status: varchar("status", { length: 12 }).notNull().default("pending"), // active | unsubscribed (pending = older confirm-by-email sign-ups)
  token: varchar("token", { length: 64 }).notNull(), // unsubscribe link (and confirm links in older emails)
  source: varchar("source", { length: 40 }).notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
});

/** Client testimonials (submitted publicly, shown only after approval). */
export const testimonials = pgTable("testimonials", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  company: text("company").notNull().default(""),
  email: text("email").notNull().default(""), // private, never shown
  text: text("text").notNull(),
  rating: integer("rating").notNull().default(5),
  status: varchar("status", { length: 12 }).notNull().default("pending"), // pending | approved | rejected
  featured: boolean("featured").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
});

/** "Ask my AI" questions (no IP or personal data) — for the AI insights page. */
export const chatLogs = pgTable(
  "chat_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    question: text("question").notNull(),
    reply: text("reply").notNull().default(""),
    answered: boolean("answered").notNull().default(true),
    model: varchar("model", { length: 40 }).notNull().default(""),
    ms: integer("ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("chat_logs_created_idx").on(t.createdAt)],
);

/** Uptime pings recorded by the scheduler. */
export const uptimeChecks = pgTable(
  "uptime_checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    target: varchar("target", { length: 100 }).notNull().default("/"),
    ok: boolean("ok").notNull(),
    status: integer("status").notNull().default(0),
    ms: integer("ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("uptime_checks_created_idx").on(t.createdAt)],
);
