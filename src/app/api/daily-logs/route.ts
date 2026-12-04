import { getDb } from "@/lib/db";
import { documents,siteUpdateDocuments,siteUpdates } from "@/lib/schema";
import { getSession } from "@/lib/session";
import { and,desc,eq,gte,inArray,lte } from "drizzle-orm";
import { NextRequest,NextResponse } from "next/server";

export const runtime = "nodejs";

async function logsWithDocuments(rows: (typeof siteUpdates.$inferSelect)[]) {
  const db = await getDb();
  const ids = rows.map((row) => row.id);
  const links = rows.length
    ? await db
        .select({
          siteUpdateId: siteUpdateDocuments.siteUpdateId,
          document: documents,
        })
        .from(siteUpdateDocuments)
        .innerJoin(documents, eq(siteUpdateDocuments.documentId, documents.id))
        .where(inArray(siteUpdateDocuments.siteUpdateId, ids))
    : [];
  return rows.map((row) => ({
    ...row,
    documents: links.filter((link) => link.siteUpdateId === row.id).map((link) => link.document),
  }));
}

export async function GET(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getDb();
  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");
  const filters = [];
  if (from) filters.push(gte(siteUpdates.date, from));
  if (to) filters.push(lte(siteUpdates.date, to));
  const rows = await db
    .select()
    .from(siteUpdates)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(siteUpdates.date), desc(siteUpdates.createdAt));
  return NextResponse.json(await logsWithDocuments(rows));
}
