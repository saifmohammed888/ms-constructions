import { getSettingsRow } from "@/lib/db";
import { googleConfigured } from "@/lib/google";
import { jsonError } from "@/lib/http";
import { envPasswordHash } from "@/lib/password";
import { NextResponse } from "next/server";

export async function GET() {
  const row = await getSettingsRow();
  if (!row) return jsonError("Missing settings", 500);
  return NextResponse.json({
    projectName: row.projectName,
    budgetTotal: row.budgetTotal ? Number(row.budgetTotal) : null,
    budgetByCategory: row.budgetByCategory ?? {},
    gcalConnected: row.gcalConnected,
    driveConnected: Boolean(row.driveFolderId),
    lastBackupAt: row.lastBackupAt,
    setupComplete: row.setupComplete,
    googleConfigured: googleConfigured(),
    hasEnvPassword: Boolean(envPasswordHash()),
  });
}
