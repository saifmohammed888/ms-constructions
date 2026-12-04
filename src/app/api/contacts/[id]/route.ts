import { getDb } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { contacts,expenses } from "@/lib/schema";
import { desc,eq } from "drizzle-orm";
import { NextRequest,NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const db = await getDb();
  const [row] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!row) return jsonError("Not found", 404);
  const paid = await db.select().from(expenses).where(eq(expenses.contactId, id)).orderBy(desc(expenses.date));
  const total = paid.reduce((s, e) => s + Number(e.amount), 0);
  return NextResponse.json({ ...row, expenses: paid, totalPaid: total });
}
