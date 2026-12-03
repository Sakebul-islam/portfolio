"use server";
import { and, asc, eq, ne } from "drizzle-orm";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import {
  clearPendingTwoFactor,
  createSession,
  destroySession,
  emailMatches,
  endAllSessions,
  isAdmin,
  passwordMatches,
  pendingTwoFactor,
  requireAdmin,
  startPendingTwoFactor,
} from "@/lib/auth";
import { twoFactorRequired, verifySecondFactor } from "@/lib/two-factor";
import { authenticationOptions, verifyPasskeySignIn } from "@/lib/passkeys";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { FEATURED_MAX, TAGS } from "@/lib/content";
import { slugify } from "@/lib/slug";
import { formId } from "@/lib/ids";
import { destroyAsset, ownImagesIn, uploadSignature } from "@/lib/cloudinary";
import { announcePages, announcePosts } from "@/lib/indexnow";
import { ValidationError, audit, checkLimits, clientInfo, maxLen, pause, rateLimit, resetLimit, safeUrl, waitText } from "@/lib/security";

export type FormState = { error?: string; ok?: boolean; locked?: boolean; twoFactor?: boolean } | undefined;

/* ───────── helpers ───────── */

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** One item per line (features, highlights). */
const lines = (f: FormData, k: string) =>
  str(f, k)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
/** Comma- or line-separated (tags, tech stack). */
const list = (f: FormData, k: string) =>
  str(f, k)
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);

function needDb() {
  if (!db) throw new Error("Database not connected — set DATABASE_URL in .env.local.");
  return db;
}

function errorMessage(err: unknown) {
  if (err instanceof ValidationError) return err.message;
  const msg = (err as Error)?.message ?? "Something went wrong.";
  if (/unique|duplicate/i.test(msg)) return "That slug is already used — pick another.";
  return msg;
}

/* ───────── auth ───────── */

const LOGIN_WINDOW = 15 * 60; // seconds
const LOGIN_PER_IP = 5; // attempts per IP per window
const LOGIN_GLOBAL = 30; // attempts across all IPs per window (slows distributed guessing)

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const { ip } = await clientInfo();
  const ipKey = `login:ip:${ip}`;

  // The visitor's own limit first; only attempts that pass it count toward the site-wide limit — so one
  // attacker hammering the form can't keep the real admin locked out.
  const hit = await checkLimits([ipKey, LOGIN_PER_IP, LOGIN_WINDOW], ["login:global", LOGIN_GLOBAL, LOGIN_WINDOW]);
  if (hit) {
    // Log a lock once per visitor per window (not every refused try — that would flood the audit log).
    if ((await rateLimit(`login:locked-logged:${ip}`, 1, LOGIN_WINDOW)).ok) await audit("login_locked", false, hit.which === "own" ? "ip limit" : "global limit");
    await pause(800);
    return { locked: true, error: `Too many sign-in attempts. For your security, login is locked for ${waitText(hit.retryAfterSec)}.` };
  }

  // Don't trim: spaces can be part of a password. Non-strings (crafted requests) are just wrong passwords.
  const raw = form.get("password");
  const password = typeof raw === "string" ? raw : "";
  const rawEmail = form.get("email");
  const email = typeof rawEmail === "string" ? rawEmail.slice(0, 254) : "";
  const remember = form.get("remember") === "on";
  // Both are always checked (same work either way) and the message never says which one was wrong.
  const [emailOk, passwordOk] = await Promise.all([emailMatches(email), passwordMatches(password)]);
  if (!emailOk || !passwordOk) {
    await audit("login_fail", false, emailOk ? "" : "wrong email");
    await pause(800); // slow down guessing; same delay for every failure
    return { error: "Wrong email or password." };
  }

  await resetLimit(ipKey);

  // Two-factor on → the password alone doesn't sign in; ask for the authenticator code next.
  if (await twoFactorRequired()) {
    try {
      await startPendingTwoFactor(remember);
    } catch (err) {
      return { error: (err as Error).message };
    }
    await audit("login_password_ok", true, "waiting for the 2FA code");
    return { twoFactor: true };
  }

  await audit("login_ok", true, remember ? "remember me (30 days)" : "");
  try {
    await createSession(remember);
  } catch (err) {
    return { error: (err as Error).message };
  }
  redirect("/admin");
}

const CODE_PER_IP = 5; // code attempts per IP per window
const CODE_GLOBAL = 20;

/** Second step of sign-in: the 6-digit authenticator code, or a recovery code. */
export async function loginTwoFactor(_: FormState, form: FormData): Promise<FormState> {
  // Only a browser that already passed the password may spend code attempts — strangers can't fill the
  // counters (and lock the real admin out) without knowing the password.
  const waiting = await pendingTwoFactor();
  if (!waiting) {
    await clearPendingTwoFactor();
    return { error: "This sign-in timed out — enter your password again." };
  }
  const { ip } = await clientInfo();
  const ipKey = `login2fa:ip:${ip}`;
  const hit = await checkLimits([ipKey, CODE_PER_IP, LOGIN_WINDOW], ["login2fa:global", CODE_GLOBAL, LOGIN_WINDOW]);
  if (hit) {
    if ((await rateLimit(`login2fa:locked-logged:${ip}`, 1, LOGIN_WINDOW)).ok) await audit("login_locked", false, "2fa code limit");
    await clearPendingTwoFactor();
    await pause(800);
    return { locked: true, error: `Too many wrong codes. For your security, sign-in is locked for ${waitText(hit.retryAfterSec)}.` };
  }
  const raw = form.get("code");
  const code = typeof raw === "string" ? raw : "";
  let how: Awaited<ReturnType<typeof verifySecondFactor>> = null;
  try {
    how = await verifySecondFactor(code);
  } catch (err) {
    return { twoFactor: true, error: (err as Error).message };
  }
  if (!how) {
    await audit("login_2fa_fail", false);
    await pause(800);
    return { twoFactor: true, error: "That code isn't right. Use the newest code from your authenticator app." };
  }

  await resetLimit(ipKey);
  await clearPendingTwoFactor();
  await audit("login_ok", true, `${how === "recovery" ? "with a recovery code" : "with 2FA"}${waiting.remember ? " · remember me (30 days)" : ""}`);
  try {
    await createSession(waiting.remember);
  } catch (err) {
    return { error: (err as Error).message };
  }
  redirect("/admin");
}

/* ───────── passkey sign-in (fingerprint / face / PIN on this device or a phone) ───────── */

const PASSKEY_PER_IP = 20; // ceremonies per IP per window (each needs the device's biometric step anyway)

export async function passkeyLoginOptions(): Promise<{ options?: Awaited<ReturnType<typeof authenticationOptions>>; error?: string }> {
  const { ip } = await clientInfo();
  const limit = await rateLimit(`passkey:ip:${ip}`, PASSKEY_PER_IP, LOGIN_WINDOW);
  if (!limit.ok) return { error: `Too many sign-in attempts. Try again in ${waitText(limit.retryAfterSec)}.` };
  try {
    return { options: await authenticationOptions() };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** A verified passkey (with its biometric/PIN check) is a full two-factor sign-in, so no password or code. */
export async function passkeyLogin(response: AuthenticationResponseJSON, remember: boolean): Promise<FormState> {
  const { ip } = await clientInfo();
  // Own counters: a passkey can't be guessed, so password-guessing floods (login:global) never block it.
  const hit = await checkLimits([`passkey-fail:ip:${ip}`, LOGIN_PER_IP, LOGIN_WINDOW], ["passkey:global", LOGIN_GLOBAL, LOGIN_WINDOW]);
  if (hit) {
    await pause(800);
    return { locked: true, error: `Too many sign-in attempts. For your security, login is locked for ${waitText(hit.retryAfterSec)}.` };
  }
  let name = "";
  try {
    if (!response || typeof response !== "object" || typeof response.id !== "string") throw new Error("Bad request.");
    name = await verifyPasskeySignIn(response);
  } catch (err) {
    await audit("login_fail", false, `passkey: ${(err as Error).message.slice(0, 80)}`);
    await pause(800);
    return { error: (err as Error).message || "The passkey couldn't be verified." };
  }
  await resetLimit(`passkey-fail:ip:${ip}`);
  await audit("login_ok", true, `with passkey "${name}"${remember ? " · remember me (30 days)" : ""}`);
  try {
    await createSession(remember === true);
  } catch (err) {
    return { error: (err as Error).message };
  }
  redirect("/admin");
}

export async function logout() {
  // Signing out ends the session everywhere (any copied cookie stops working). Only a real admin session
  // can do that — strangers calling this action just get redirected, with nothing logged.
  if (await isAdmin()) {
    await endAllSessions();
    await audit("logout", true);
  }
  await destroySession();
  redirect("/"); // never reveal the login address
}

/* ───────── posts ───────── */

export async function savePost(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const id = formId(form);
  const title = str(form, "title");
  if (!title) return { error: "Title is required." };
  const slug = slugify(str(form, "slug") || title);
  if (!slug) return { error: "Please use letters or numbers in the title or slug." };
  const published = form.get("published") === "on";
  let values;
  try {
    values = {
      title: maxLen(title, 200, "Title"),
      slug,
      excerpt: maxLen(str(form, "excerpt"), 500, "Excerpt"),
      content: maxLen(String(form.get("content") ?? ""), 100_000, "Content"),
      coverUrl: safeUrl(str(form, "coverUrl"), "Cover image") || null,
      tags: list(form, "tags").slice(0, 12).map((t) => t.slice(0, 40)),
      published,
      updatedAt: new Date(),
    };
  } catch (err) {
    return { error: errorMessage(err) };
  }

  let savedId = id;
  let oldCover: string | null = null;
  let liveNow = false; // published with a publish time that has already arrived
  try {
    const d = needDb();
    if (id) {
      const [current] = await d
        .select({ publishedAt: schema.posts.publishedAt, slug: schema.posts.slug, coverUrl: schema.posts.coverUrl })
        .from(schema.posts)
        .where(eq(schema.posts.id, id));
      oldCover = current?.coverUrl ?? null;
      const publishedAt = published ? (current?.publishedAt ?? new Date()) : current?.publishedAt ?? null;
      await d.update(schema.posts).set({ ...values, publishedAt }).where(eq(schema.posts.id, id));
      liveNow = published && !!publishedAt && publishedAt <= new Date();
      if (current?.slug && current.slug !== slug) updateTag(`post:${current.slug}`);
    } else {
      const [row] = await d
        .insert(schema.posts)
        .values({ ...values, publishedAt: published ? new Date() : null })
        .returning({ id: schema.posts.id });
      savedId = row.id;
      liveNow = published;
    }
  } catch (err) {
    return { error: errorMessage(err) };
  }
  // Cover replaced or removed → delete the old file from Cloudinary.
  if (oldCover && oldCover !== values.coverUrl) await destroyAsset(oldCover);
  updateTag(TAGS.posts);
  updateTag(`post:${slug}`);
  // New or edited live post → tell Google, Bing & co. straight away (after the response, so saving stays fast).
  if (liveNow) after(() => announcePosts([slug]).catch(() => {}));
  if (!id) redirect(`/admin/posts/${savedId}?saved=1`);
  return { ok: true };
}

export async function deletePost(form: FormData) {
  await requireAdmin();
  const id = formId(form);
  if (!id) redirect("/admin/posts");
  const d = needDb();
  const [row] = await d
    .delete(schema.posts)
    .where(eq(schema.posts.id, id))
    .returning({ slug: schema.posts.slug, coverUrl: schema.posts.coverUrl, content: schema.posts.content });
  // Remove the post's images from Cloudinary too: the cover and every image inside the article
  // (each is kept if another post, cover or project still uses it).
  if (row) for (const url of [row.coverUrl, ...(await ownImagesIn(row.content))]) await destroyAsset(url);
  if (row) after(() => announcePages([`/blog/${row.slug}`, "/blog", "/"]).catch(() => {})); // gone → engines drop it sooner
  updateTag(TAGS.posts);
  if (row) updateTag(`post:${row.slug}`);
  redirect("/admin/posts");
}

/* ───────── projects ───────── */

export async function saveProject(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const id = formId(form);
  const title = str(form, "title");
  if (!title) return { error: "Title is required." };
  const accent = str(form, "accent");
  let values;
  try {
    values = {
      title: maxLen(title, 120, "Title"),
      slug: slugify(str(form, "slug") || title),
      tag: maxLen(str(form, "tag"), 120, "Tagline"),
      role: maxLen(str(form, "role"), 80, "Role"),
      description: maxLen(str(form, "description"), 1500, "Description"),
      features: lines(form, "features").slice(0, 12).map((f) => f.slice(0, 200)),
      learned: lines(form, "learned").slice(0, 8).map((f) => f.slice(0, 300)),
      stack: list(form, "stack").slice(0, 20).map((t) => t.slice(0, 40)),
      imageUrl: safeUrl(str(form, "imageUrl"), "Screenshot"),
      liveUrl: safeUrl(str(form, "liveUrl"), "Live URL"),
      clientUrl: safeUrl(str(form, "clientUrl"), "Client repo URL"),
      serverUrl: safeUrl(str(form, "serverUrl"), "Server repo URL"),
      previewUrl: safeUrl(str(form, "previewUrl"), "Live preview URL"),
      caseStudy: maxLen(String(form.get("caseStudy") ?? "").replace(/\r\n?/g, "\n").trim(), 40000, "Case study"),
      accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : "#d4ff3f",
      sortOrder: Math.max(-999, Math.min(999, Number(form.get("sortOrder")) || 0)),
      sales: Math.max(0, Math.min(1_000_000, Math.round(Number(form.get("sales")) || 0))),
      visible: form.get("visible") === "on",
      featured: form.get("featured") === "on",
      updatedAt: new Date(),
    };
  } catch (err) {
    return { error: errorMessage(err) };
  }
  let savedId = id;
  let oldImage: string | null = null;
  try {
    const d = needDb();
    if (values.featured) {
      // The home page shows at most 5 — say which ones hold the slots instead of silently dropping one.
      const others = await d
        .select({ title: schema.projects.title })
        .from(schema.projects)
        .where(id ? and(eq(schema.projects.featured, true), ne(schema.projects.id, id)) : eq(schema.projects.featured, true))
        .orderBy(asc(schema.projects.sortOrder), asc(schema.projects.id));
      if (others.length >= FEATURED_MAX)
        return {
          error: `Only ${FEATURED_MAX} projects can be pinned to the home page, and ${others.length} already are (${others
            .map((o) => o.title)
            .join(", ")}). Unpin one of them first, or save this one without "Pin to home page".`,
        };
    }
    if (id) {
      const [current] = await d.select({ imageUrl: schema.projects.imageUrl }).from(schema.projects).where(eq(schema.projects.id, id));
      oldImage = current?.imageUrl ?? null;
      await d.update(schema.projects).set(values).where(eq(schema.projects.id, id));
    } else savedId = (await d.insert(schema.projects).values(values).returning({ id: schema.projects.id }))[0].id;
  } catch (err) {
    return { error: errorMessage(err) };
  }
  // Screenshot replaced or removed → delete the old file from Cloudinary.
  if (oldImage && oldImage !== values.imageUrl) await destroyAsset(oldImage);
  updateTag(TAGS.projects);
  // Home shows the top projects, /work lists them all, and each visible project has its own page.
  after(() => announcePages(["/", "/work", ...(values.visible ? [`/work/${values.slug}`] : [])]).catch(() => {}));
  if (!id) redirect(`/admin/projects/${savedId}?saved=1`);
  return { ok: true };
}

/** Quick actions on Admin → Projects: show / hide a project, or put it on / take it off the home page. */
export async function toggleProject(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const pid = formId(form);
  const field = str(form, "field");
  if (!pid || (field !== "visible" && field !== "featured")) return { error: "Invalid request." };
  try {
    const d = needDb();
    const [row] = await d
      .select({ visible: schema.projects.visible, featured: schema.projects.featured })
      .from(schema.projects)
      .where(eq(schema.projects.id, pid));
    if (!row) return { error: "That project no longer exists." };
    const next = !row[field];
    if (field === "featured" && next) {
      const others = await d
        .select({ title: schema.projects.title })
        .from(schema.projects)
        .where(and(eq(schema.projects.featured, true), ne(schema.projects.id, pid)))
        .orderBy(asc(schema.projects.sortOrder), asc(schema.projects.id));
      if (others.length >= FEATURED_MAX)
        return {
          error: `Only ${FEATURED_MAX} projects can be pinned to the home page, and ${others.length} already are (${others
            .map((o) => o.title)
            .join(", ")}). Unpin one first.`,
        };
    }
    await d
      .update(schema.projects)
      .set({ [field]: next, updatedAt: new Date() })
      .where(eq(schema.projects.id, pid));
  } catch (err) {
    return { error: errorMessage(err) };
  }
  updateTag(TAGS.projects);
  after(() => announcePages(["/", "/work"]).catch(() => {}));
  return { ok: true };
}

/** Grid or list layout for Admin → Projects (kept in a cookie for the next visit). */
export async function setProjectsView(view: "grid" | "list") {
  await requireAdmin();
  (await cookies()).set("admin_projects_view", view === "list" ? "list" : "grid", {
    path: "/admin",
    maxAge: 31536000,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}

export async function deleteProject(form: FormData) {
  await requireAdmin();
  const pid = formId(form);
  if (!pid) redirect("/admin/projects");
  const [row] = await needDb()
    .delete(schema.projects)
    .where(eq(schema.projects.id, pid))
    .returning({ imageUrl: schema.projects.imageUrl });
  await destroyAsset(row?.imageUrl);
  updateTag(TAGS.projects);
  after(() => announcePages(["/", "/work"]).catch(() => {}));
  redirect("/admin/projects");
}

/* ───────── experience ───────── */

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function saveJob(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const id = formId(form);
  const title = str(form, "title");
  const company = str(form, "company");
  const start = str(form, "start");
  const current = form.get("current") === "on";
  const end = current ? null : str(form, "end") || null;
  if (!title || !company) return { error: "Job title and company are required." };
  if (title.length > 120 || company.length > 120) return { error: "Job title and company must be under 120 characters." };
  if (!MONTH.test(start)) return { error: "Start must be a month like 2024-04." };
  if (end && !MONTH.test(end)) return { error: "End must be a month like 2025-06, or tick “I currently work here”." };
  // Products: "Name | https://link | one-line description | what I did | …" (all but the name optional) — a bad link is reported, not saved.
  let products: string[];
  let logo: string;
  try {
    logo = safeUrl(str(form, "logo").slice(0, 500), "Logo");
    products = lines(form, "products")
      .slice(0, 8)
      .map((line) => {
        const [name = "", link = "", about = "", ...points] = line.split("|").map((s) => s.replace(/\s+/g, " ").trim());
        const url = link ? safeUrl(link, `The link for “${name.slice(0, 40)}”`) : "";
        const parts = [name.slice(0, 60), url, about.slice(0, 160), ...points.filter(Boolean).slice(0, 8).map((p) => p.slice(0, 300))];
        return parts.join(" | ").replace(/( \| )+$/, "");
      })
      .filter((p) => p && !p.startsWith(" |") && !p.startsWith("|"));
  } catch (err) {
    return { error: errorMessage(err) };
  }
  const values = {
    title,
    company,
    monogram: str(form, "monogram").slice(0, 4) || company.slice(0, 2).toUpperCase(),
    logo,
    type: str(form, "type") || "Full-time",
    mode: str(form, "mode") || "On-site",
    location: str(form, "location").slice(0, 120),
    start,
    end,
    summary: str(form, "summary").slice(0, 600),
    highlights: lines(form, "highlights").slice(0, 12).map((h) => h.slice(0, 400)),
    stack: list(form, "stack").slice(0, 20).map((t) => t.slice(0, 40)),
    products,
    sortOrder: Math.max(-999, Math.min(999, Number(form.get("sortOrder")) || 0)),
    updatedAt: new Date(),
  };
  let savedId = id;
  try {
    const d = needDb();
    if (id) await d.update(schema.jobs).set(values).where(eq(schema.jobs.id, id));
    else savedId = (await d.insert(schema.jobs).values(values).returning({ id: schema.jobs.id }))[0].id;
  } catch (err) {
    return { error: errorMessage(err) };
  }
  updateTag(TAGS.jobs);
  after(() => announcePages(["/", "/experience"]).catch(() => {})); // work history is on both pages
  if (!id) redirect(`/admin/experience/${savedId}?saved=1`);
  return { ok: true };
}

export async function deleteJob(form: FormData) {
  await requireAdmin();
  const jid = formId(form);
  if (jid) await needDb().delete(schema.jobs).where(eq(schema.jobs.id, jid));
  updateTag(TAGS.jobs);
  after(() => announcePages(["/", "/experience"]).catch(() => {}));
  redirect("/admin/experience");
}

/* ───────── Cloudinary (all assets live under the "portfolio" folder) ───────── */

export async function getUploadSignature(folder: "blog" | "projects") {
  await requireAdmin();
  if (folder !== "blog" && folder !== "projects") return { error: "Invalid folder." } as const;
  const { ip } = await clientInfo();
  const limit = await rateLimit(`upload:${ip}`, 30, 600);
  if (!limit.ok) return { error: `Upload limit reached — try again in ${waitText(limit.retryAfterSec)}.` } as const;
  return (await uploadSignature(folder)) ?? ({ error: "Cloudinary isn't configured — add CLOUDINARY_* to .env.local." } as const);
}

/** Delete an image that was uploaded in the editor but replaced before saving. */
export async function discardUpload(url: string) {
  await requireAdmin();
  if (typeof url !== "string" || url.length > 500) return;
  await destroyAsset(url); // no-op if it's saved on any post/project, or not ours
}
