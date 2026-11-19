import "server-only";
import { asc, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { escapeHtml, mailConfig, notifyOwner } from "@/lib/mailer";
import { queryLabel } from "@/lib/query-types";
import { dueFollowUpsWhere } from "./leads-query";

const MAX_PER_DIGEST = 50;
const STAGE_LABEL: Record<string, string> = { new: "New", talking: "Talking", proposal: "Proposal", won: "Won", lost: "Lost" };

const dhaka = (d: Date) =>
  d.toLocaleString("en-US", { timeZone: "Asia/Dhaka", weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const snippet = (s: string, max = 180) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

/**
 * Leads / CRM: emails you ONE digest when follow-up dates come due (run every ~5 min by maintenance).
 * Each follow-up is reminded once — `reminded_at` is stamped after the email goes out.
 */
export async function sendFollowUpReminders(): Promise<string> {
  if (!db) return "leads: no database";

  const cfg = await mailConfig();
  if (!cfg.user || !cfg.pass || !cfg.owner) return "leads: mail not configured";

  const m = schema.messages;
  const now = new Date();
  const due = await db
    .select({ id: m.id, name: m.name, type: m.type, stage: m.stage, message: m.message, followUpAt: m.followUpAt })
    .from(m)
    .where(dueFollowUpsWhere(m, now))
    .orderBy(asc(m.followUpAt))
    .limit(MAX_PER_DIGEST);
  if (!due.length) return "leads: no reminders due";

  const board = `${cfg.site}/admin/leads`;
  const rows = due
    .map(
      (l) => `<tr><td style="padding:14px 0;border-top:1px solid #eee">
<div style="font-size:15px"><strong>${escapeHtml(l.name)}</strong>
<span style="display:inline-block;margin-left:6px;padding:1px 7px;border-radius:6px;background:#f1f5e0;color:#3f5200;font-size:12px">${escapeHtml(queryLabel(l.type))}</span>
<span style="display:inline-block;margin-left:4px;padding:1px 7px;border-radius:6px;background:#f2f2f2;color:#555;font-size:12px">${escapeHtml(STAGE_LABEL[l.stage] ?? l.stage)}</span></div>
<div style="margin-top:4px;color:#b42318;font-size:13px">Follow up: ${escapeHtml(dhaka(l.followUpAt!))} (Dhaka)</div>
<div style="margin-top:6px;color:#555;font-size:14px;line-height:1.5">${escapeHtml(snippet(l.message))}</div>
<div style="margin-top:6px;font-size:13px"><a href="${board}?lead=${l.id}" style="color:#3f5200">Open lead →</a></div>
</td></tr>`,
    )
    .join("");

  const subject = due.length === 1 ? `Follow-up due: ${due[0].name}` : `Follow-ups due: ${due.length} leads`;
  const html = `<p style="margin:0 0 8px;color:#333;font-size:15px">${
    due.length === 1 ? "A lead is waiting for your follow-up:" : `${due.length} leads are waiting for your follow-up:`
  }</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table>
<p style="margin:22px 0 0"><a href="${board}" style="display:inline-block;background:#0a0a0b;color:#d4ff3f;text-decoration:none;font-weight:600;border-radius:10px;padding:10px 16px;font-size:14px">Open the Leads board</a></p>`;

  const sent = await notifyOwner(subject, html);
  if (!sent) return "leads: mail not configured";

  await db.update(m).set({ remindedAt: now }).where(inArray(m.id, due.map((l) => l.id)));
  return `leads: ${due.length} reminder${due.length === 1 ? "" : "s"} sent`;
}
