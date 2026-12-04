/* eslint-disable @typescript-eslint/no-explicit-any */
import { getDb } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { approvals,decisions,drawingRevisions,materials,siteUpdates,snags } from "@/lib/schema";
import { getSession } from "@/lib/session";
import { desc,eq } from "drizzle-orm";
import { NextRequest,NextResponse } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

const types = ["site-updates", "materials", "snags", "decisions", "approvals", "drawing-revisions"] as const;
type RecordType = (typeof types)[number];
const typeSchema = z.enum(types);

function table(type: RecordType) {
  return { "site-updates": siteUpdates, materials, snags, decisions, approvals, "drawing-revisions": drawingRevisions }[type];
}

export async function GET(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = typeSchema.safeParse(req.nextUrl.searchParams.get("type"));
  if (!parsed.success) return jsonError(`type must be one of: ${types.join(", ")}`, 400);
  const db = await getDb();
  const projectId = req.nextUrl.searchParams.get("projectId");
  const selected = table(parsed.data) as any;
  const sortColumn = parsed.data === "drawing-revisions" ? selected.revisionDate : selected.createdAt;
  const rows = await (db as any).select().from(selected).where(projectId ? eq(selected.projectId, projectId) : undefined).orderBy(desc(sortColumn)) as unknown[];
  return NextResponse.json(rows);
}
