#!/usr/bin/env node
/**
 * Import blog posts from a JSON file into Neon, uploading each cover image to
 * Cloudinary (portfolio/blog) by URL. Safe to re-run: existing slugs are skipped.
 *
 *   node scripts/import-posts.mjs path/to/posts.json [--draft]
 *
 * JSON: [{ date: "2026-11-05", title, slug?, excerpt, tags: [], content: "markdown",
 *          image?: { url, credit, creditUrl, source } }]
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import nextEnv from "@next/env";
import { neon } from "@neondatabase/serverless";

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });

const [file, flag] = process.argv.slice(2);
if (!file) {
  console.error("Usage: node scripts/import-posts.mjs posts.json [--draft]");
  process.exit(1);
}
const published = flag !== "--draft";
const posts = JSON.parse(readFileSync(file, "utf8"));
const sql = neon(process.env.DATABASE_URL);

const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: secret } = process.env;
const sign = (p) =>
  createHash("sha1")
    .update(Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("&") + secret)
    .digest("hex");

const slugify = (s) =>
  s.normalize("NFKC").toLowerCase().replace(/['’"]/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 120);

async function uploadCover(url, slug) {
  if (!url || !cloud || !apiKey || !secret) return null;
  const timestamp = Math.round(Date.now() / 1000);
  const folder = "portfolio/blog";
  const public_id = `${slug}`.slice(0, 100);
  const params = { folder, public_id, timestamp, overwrite: "true" };
  const body = new FormData();
  body.append("file", url); // Cloudinary fetches the remote image itself
  for (const [k, v] of Object.entries(params)) body.append(k, String(v));
  body.append("api_key", apiKey);
  body.append("signature", sign(params));
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body });
  const out = await res.json();
  if (!res.ok) throw new Error(out?.error?.message || `Cloudinary HTTP ${res.status}`);
  return out.secure_url;
}

let added = 0;
for (const p of posts) {
  const slug = p.slug || slugify(p.title);
  const [exists] = await sql`select id from posts where slug = ${slug} limit 1`;
  if (exists) {
    console.log(`= skip (exists)  ${slug}`);
    continue;
  }
  let cover = null;
  try {
    cover = await uploadCover(p.image?.url, slug);
  } catch (err) {
    console.warn(`! cover failed for ${slug}: ${err.message}`);
  }
  const content =
    p.content.trim() +
    (p.image?.credit
      ? `\n\n---\n\n*Cover photo by [${p.image.credit}](${p.image.creditUrl || p.image.url}) on ${p.image.source || "Unsplash"}.*`
      : "");
  // Publish at 10:00 Dhaka time (04:00 UTC) on the given day.
  const publishedAt = new Date(`${p.date}T04:00:00.000Z`);
  await sql`
    insert into posts (slug, title, excerpt, content, cover_url, tags, published, published_at, created_at, updated_at)
    values (${slug}, ${p.title}, ${p.excerpt}, ${content}, ${cover}, ${p.tags ?? []}, ${published}, ${publishedAt}, ${publishedAt}, ${publishedAt})`;
  added++;
  console.log(`+ ${p.date}  ${slug}${cover ? "  (cover ✓)" : "  (no cover)"}`);
}
console.log(`\nDone — ${added} post(s) added${published ? "" : " as drafts"}.`);
