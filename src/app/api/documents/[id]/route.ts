import { getDb } from "@/lib/db";
import { refreshThumbnail } from "@/lib/google";
import { jsonError } from "@/lib/http";
import { documents } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { NextRequest,NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const db = await getDb();
  const [existing] = await db.select().from(documents).where(eq(documents.id, id));
  if (!existing) return jsonError("Not found", 404);
  if (!existing.thumbnailUrl) {
    const meta = await refreshThumbnail(existing.driveFileId);
    if (meta?.thumbnailLink) {
      const [row] = await db
        .update(documents)
        .set({ thumbnailUrl: meta.thumbnailLink, webViewLink: meta.webViewLink || existing.webViewLink })
        .where(eq(documents.id, id))
        .returning();
      return NextResponse.json(row);
    }
  }
  return NextResponse.json(existing);
}
