import { getDb } from "@/lib/db";
import { projectTrackers } from "@/lib/schema";
import { desc,eq } from "drizzle-orm";
import { NextRequest,NextResponse } from "next/server";

const allowed = new Set(["decisions", "learnings", "savings", "quotations", "issues"]);

export async function GET(req: NextRequest) {
  const tracker = req.nextUrl.searchParams.get("tracker") ?? "";
  if (!allowed.has(tracker)) return NextResponse.json({ error: "Invalid tracker" }, { status: 400 });
  const db = await getDb();
  return NextResponse.json(await db.select().from(projectTrackers).where(eq(projectTrackers.tracker, tracker)).orderBy(desc(projectTrackers.createdAt)));
}
