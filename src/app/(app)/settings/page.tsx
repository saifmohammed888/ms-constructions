"use client";

import { Suspense, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageLoader, Spinner } from "@/components/ui/spinner";
import { ClaudeHint } from "@/components/claude-hint";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from "@/lib/constants";
import { formatInr } from "@/lib/format";

type Settings = { projectName: string; budgetTotal: number | null; budgetByCategory: Record<string, number>; gcalConnected: boolean; driveConnected: boolean; lastBackupAt: string | null; googleConfigured: boolean };

const CLAUDE_ACTIONS = [
  ["Work log", "work_log_create, work_log_update"],
  ["Expenses", "expense_create, expense_update"],
  ["Tasks", "task_create, task_update"],
  ["Contacts", "contact_create, contact_update"],
  ["Photos and files", "file_upload_request (phone link), file_attach_drive, document_update"],
  ["Linking files", "document_suggest, document_link"],
  ["Trackers", "tracker_create, tracker_update"],
  ["Budgets", "settings_update"],
];

function SettingsInner() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["settings"], queryFn: async () => (await (await fetch("/api/settings")).json()) as Settings });

  useEffect(() => {
    const g = params.get("google");
    if (g === "ok") toast.success("Google connected. Drive folders are ready.");
    if (g === "error") toast.error(params.get("reason") || "Google connect failed. Try again.");
    if (g === "denied") toast.error("Google access was not granted.");
  }, [params]);

  const backup = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/backup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Backup failed");
    },
    onSuccess: () => { toast.success("Backup uploaded to Drive"); qc.invalidateQueries({ queryKey: ["settings"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    qc.clear();
    window.location.assign("/login");
  };

  if (settings.isLoading) return <PageLoader label="Loading settings…" />;
  const s = settings.data;
  const categoryTotal = Object.values(s?.budgetByCategory ?? {}).reduce((a, b) => a + Number(b || 0), 0);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="text-base">Project</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <div className="flex justify-between gap-2"><span className="text-muted-foreground">Name</span><span className="font-medium">{s?.projectName}</span></div>
          <div className="flex justify-between gap-2"><span className="text-muted-foreground">Total budget</span><span className="font-medium">{s?.budgetTotal != null ? formatInr(s.budgetTotal) : "Not set"}</span></div>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 border-t pt-3">
            {EXPENSE_CATEGORIES.map((c) => (
              <li key={c} className="flex justify-between gap-2"><span className="text-muted-foreground">{EXPENSE_CATEGORY_LABELS[c]}</span><span>{s?.budgetByCategory?.[c] != null ? formatInr(s.budgetByCategory[c]) : "—"}</span></li>
            ))}
          </ul>
          {categoryTotal > 0 && <p className="text-xs text-muted-foreground">Category budgets add up to {formatInr(categoryTotal)}{s?.budgetTotal ? `, ${formatInr(Math.abs(categoryTotal - s.budgetTotal))} ${categoryTotal > s.budgetTotal ? "more" : "less"} than the total budget` : ""}.</p>}
          <ClaudeHint example="Set the total budget to ₹1.2 crore and finishing to ₹8 lakh" />
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="text-base">Google Drive and Calendar</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p>Drive: <strong>{s?.driveConnected ? "Connected" : "Not connected"}</strong> · Calendar: <strong>{s?.gcalConnected ? "Connected" : "Not connected"}</strong></p>
          {!s?.googleConfigured && <p className="text-muted-foreground">Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the deployment settings first.</p>}
          <p className="text-muted-foreground">Connecting needs your Google sign-in, so it stays here. Claude uses the same connection to store files.</p>
          <Button className="min-h-11" onClick={() => window.location.assign("/api/auth/google")}>{s?.driveConnected ? "Reconnect Google" : "Connect Google"}</Button>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="text-base">Backup</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p>Last successful backup: {s?.lastBackupAt ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(s.lastBackupAt)) : "Not recorded yet"}</p>
          <p className="text-muted-foreground">Runs every Sunday at 8 pm to Drive/Backups.</p>
          <Button variant="outline" className="min-h-11 gap-2" onClick={() => backup.mutate()} disabled={backup.isPending}>{backup.isPending && <Spinner />}Back up now</Button>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="text-base">Adding and changing data</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p className="text-muted-foreground">This app shows your project. Everything is added or changed by asking Claude, which uses these MS Constructions actions:</p>
          <dl className="flex flex-col divide-y">
            {CLAUDE_ACTIONS.map(([what, tools]) => <div key={what} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:justify-between"><dt className="font-medium">{what}</dt><dd className="font-mono text-xs text-muted-foreground">{tools}</dd></div>)}
          </dl>
        </CardContent>
      </Card>

      <Button className="min-h-11" variant="ghost" onClick={logout}>Sign out</Button>
    </div>
  );
}

export default function SettingsPage() {
  return <Suspense><SettingsInner /></Suspense>;
}
