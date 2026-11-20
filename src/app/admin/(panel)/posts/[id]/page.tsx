import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import RequestTime from "@/components/admin/RequestTime";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { isUuid } from "@/lib/ids";
import { requireAdmin } from "@/lib/auth";
import { deletePost } from "@/app/admin/actions";
import PostEditor, { type PostInput } from "@/components/admin/PostEditor";
import { DeleteButton } from "@/components/admin/fields";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import PostAnalytics from "@/components/admin/PostAnalytics";
import { getPostDetail } from "@/lib/features/analytics";

const blank: PostInput = { title: "", slug: "", excerpt: "", content: "", coverUrl: null, tags: [], published: false };

async function EditPost({ params, searchParams }: PageProps<"/admin/posts/[id]">) {
  await requireAdmin(); // full session check — this data never loads for anyone else
  await connection(); // admin is always live data (request-time)
  const { id } = await params;
  const { saved } = await searchParams;
  if (!db) return (<><PageHead title="Blog post" back="/admin/posts" /><NoDb /></>);

  // Every tag used on any post, most-used first — offered as suggestions.
  const tagRows = await db.execute<{ tag: string }>(
    sql`select t as tag from posts, unnest(tags) as t group by t order by count(*) desc, t limit 30`,
  );
  const allTags = tagRows.rows.map((r) => r.tag);

  let post = blank;
  if (id !== "new") {
    if (!isUuid(id)) notFound();
    const [row] = await db.select().from(schema.posts).where(eq(schema.posts.id, id)).limit(1);
    if (!row) notFound();
    post = row;
  }
  const now = new Date();
  const live = Boolean(post.published && post.publishedAt && post.publishedAt <= now);
  const detail = post.id && post.slug ? await getPostDetail(post.slug, 30).catch(() => null) : null;

  return (
    <>
      <PageHead title={post.id ? "Edit post" : "New post"} back="/admin/posts">
        {post.id && <DeleteButton action={deletePost} id={post.id} what="post" />}
      </PageHead>
      <PostEditor key={post.id ?? "new"} post={post} created={saved === "1"} allTags={allTags} />
      {post.id && <PostAnalytics detail={detail} slug={post.slug} live={live} now={now.getTime()} />}
    </>
  );
}

// Prerender the "new" form; real ids are resolved at request time (behind admin auth).
export function generateStaticParams() {
  return [{ id: "new" }];
}

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default function Page(props: PageProps<"/admin/posts/[id]">) {
  return (
    <>
      <Suspense fallback={null}>
        <RequestTime />
      </Suspense>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-ink-2" />}>
        <EditPost {...props} />
      </Suspense>
    </>
  );
}
