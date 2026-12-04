import { getDb } from "@/lib/db";
import { contacts } from "@/lib/schema";
import { and,desc,eq,like,or } from "drizzle-orm";
import { NextRequest,NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const db = await getDb();
  const role = req.nextUrl.searchParams.get("role");
  const q = req.nextUrl.searchParams.get("q")?.trim();
  const filters = [];
  if (role) filters.push(eq(contacts.role, role));
  if (q) {
    filters.push(
      or(like(contacts.name, `%${q}%`), like(contacts.phone, `%${q}%`), like(contacts.email, `%${q}%`))!,
    );
  }
  const rows = await db
    .select()
    .from(contacts)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(contacts.updatedAt));
  return NextResponse.json(rows);
}
