import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { documents, expenseDocuments, expenses, siteUpdateDocuments, siteUpdates } from "@/lib/schema";
import { jsonError } from "@/lib/http";
import { getSession } from "@/lib/session";
import { documentLinkSchema } from "@/lib/zod-schemas";

export const runtime = "nodejs";

/**
 * Links existing Documents files to an expense or a work log, or removes those
 * links. Files are never copied or re-uploaded, and a file can serve many records.
 */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = documentLinkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the selection");
  const { action, expenseId, workLogId } = parsed.data;
  const ids = [...new Set(parsed.data.documentIds)];

  const db = await getDb();
  const existing = await db.select({ id: documents.id }).from(documents).where(inArray(documents.id, ids));
  if (existing.length !== ids.length) return jsonError("Some files no longer exist. Refresh and try again.", 404);

  if (expenseId) {
    const [expense] = await db.select({ id: expenses.id }).from(expenses).where(eq(expenses.id, expenseId));
    if (!expense) return jsonError("That expense no longer exists.", 404);
    if (action === "link") {
      await db.insert(expenseDocuments).values(ids.map((documentId) => ({ expenseId, documentId }))).onConflictDoNothing();
      // The first linked file becomes the primary receipt when the expense has none.
      await db.update(expenses).set({ receiptDocId: ids[0] }).where(and(eq(expenses.id, expenseId), isNull(expenses.receiptDocId)));
    } else {
      await db.delete(expenseDocuments).where(and(eq(expenseDocuments.expenseId, expenseId), inArray(expenseDocuments.documentId, ids)));
      await db.update(expenses).set({ receiptDocId: null }).where(and(eq(expenses.id, expenseId), inArray(expenses.receiptDocId, ids)));
    }
  } else if (workLogId) {
    const [log] = await db.select({ id: siteUpdates.id }).from(siteUpdates).where(eq(siteUpdates.id, workLogId));
    if (!log) return jsonError("That work log no longer exists.", 404);
    if (action === "link") {
      await db.insert(siteUpdateDocuments).values(ids.map((documentId) => ({ siteUpdateId: workLogId, documentId }))).onConflictDoNothing();
    } else {
      await db.delete(siteUpdateDocuments).where(and(eq(siteUpdateDocuments.siteUpdateId, workLogId), inArray(siteUpdateDocuments.documentId, ids)));
    }
  }

  return NextResponse.json({ ok: true, count: ids.length }, { headers: { "Cache-Control": "no-store" } });
}
