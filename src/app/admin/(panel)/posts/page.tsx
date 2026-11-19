import { connection } from "next/server";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";

const fmt = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default async function PostsAdmin() {
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="Blog posts" /><NoDb /></>);
  const rows = await db
    .select({
      id: schema.posts.id,
      title: schema.posts.title,
      slug: schema.posts.slug,
      published: schema.posts.published,
      publishedAt: schema.posts.publishedAt,
      updatedAt: schema.posts.updatedAt,
      tags: schema.posts.tags,
    })
    .from(schema.posts)
    .orderBy(desc(schema.posts.updatedAt));

  return (
    <>
      <PageHead title="Blog posts" newHref="/admin/posts/new" newLabel="New post" />
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-10 text-center text-dim">
          No posts yet. <Link href="/admin/posts/new" className="text-volt">Write your first one →</Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-ink-2 text-xs text-dim">
              <tr>
                <th className="px-4 py-3 font-medium">Title</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="hidden px-4 py-3 font-medium sm:table-cell">Published</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Updated</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-ink-2/60">
                  <td className="px-4 py-3">
                    <Link href={`/admin/posts/${r.id}`} className="font-medium hover:text-volt">
                      {r.title}
                    </Link>
                    <p className="font-mono text-xs text-dim">/blog/{r.slug}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${r.published ? "bg-volt/15 text-volt" : "bg-ink-3 text-dim"}`}>
                      {r.published ? "Published" : "Draft"}
                    </span>
                  </td>
                  <td className="hidden px-4 py-3 text-dim sm:table-cell">{fmt(r.publishedAt)}</td>
                  <td className="hidden px-4 py-3 text-dim md:table-cell">{fmt(r.updatedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/admin/posts/${r.id}`} className="text-dim hover:text-paper">
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
