import { sql } from "drizzle-orm";
import { boolean, integer, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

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
  ...timestamps,
});

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  title: text("title").notNull(),
  tag: text("tag").notNull().default(""),
  role: text("role").notNull().default(""),
  description: text("description").notNull().default(""),
  features: text("features").array().notNull().default(emptyArray),
  stack: text("stack").array().notNull().default(emptyArray),
  imageUrl: text("image_url").notNull().default(""),
  liveUrl: text("live_url").notNull().default(""),
  clientUrl: text("client_url").notNull().default(""),
  serverUrl: text("server_url").notNull().default(""),
  accent: varchar("accent", { length: 20 }).notNull().default("#d4ff3f"),
  sortOrder: integer("sort_order").notNull().default(0),
  visible: boolean("visible").notNull().default(true),
  ...timestamps,
});

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  company: text("company").notNull(),
  monogram: varchar("monogram", { length: 4 }).notNull().default(""),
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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
