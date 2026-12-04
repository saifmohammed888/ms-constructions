"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { EXPENSE_CATEGORY_LABELS, type ExpenseCategory } from "@/lib/constants";
import { formatDate, formatInr } from "@/lib/format";
import { cn } from "@/lib/utils";

type Target = { kind: "expense"; id: string; label: string; detail: string } | { kind: "log"; id: string; label: string; detail: string };
type ExpenseRow = { id: string; amount: string; category: string; date: string; notes: string | null };
type LogRow = { id: string; date: string; workCompleted: string; status: string };

/**
 * Attach or detach the selected Documents files on an expense or work log.
 * Files are linked, never copied, so one photo can support several records.
 */
export function LinkDocumentsDialog({
  open,
  onOpenChange,
  documentIds,
  mode,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentIds: string[];
  mode: "link" | "unlink";
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"expense" | "log">("expense");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Target | null>(null);

  const expenses = useQuery({
    queryKey: ["expenses", "link-picker"],
    enabled: open && tab === "expense",
    queryFn: async () => {
      const res = await fetch("/api/expenses");
      if (!res.ok) throw new Error("Could not load expenses");
      return ((await res.json()) as { items: ExpenseRow[] }).items;
    },
  });

  const logs = useQuery({
    queryKey: ["daily-logs", "link-picker"],
    enabled: open && tab === "log",
    queryFn: async () => {
      const res = await fetch("/api/daily-logs");
      if (!res.ok) throw new Error("Could not load work logs");
      return (await res.json()) as LogRow[];
    },
  });

  const expenseTargets = useMemo<Target[]>(() => {
    const needle = search.trim().toLowerCase();
    return (expenses.data ?? [])
      .map((e) => ({
        kind: "expense" as const,
        id: e.id,
        label: `${EXPENSE_CATEGORY_LABELS[e.category as ExpenseCategory] ?? e.category} · ${formatInr(e.amount, true)}`,
        detail: `${formatDate(e.date)}${e.notes ? ` · ${e.notes}` : ""}`,
      }))
      .filter((t) => !needle || `${t.label} ${t.detail}`.toLowerCase().includes(needle))
      .slice(0, 200);
  }, [expenses.data, search]);

  const logTargets = useMemo<Target[]>(() => {
    const needle = search.trim().toLowerCase();
    return (logs.data ?? [])
      .map((l) => ({
        kind: "log" as const,
        id: l.id,
        label: formatDate(l.date),
        detail: l.workCompleted.replace(/\s+/g, " ").slice(0, 120),
      }))
      .filter((t) => !needle || `${t.label} ${t.detail}`.toLowerCase().includes(needle))
      .slice(0, 200);
  }, [logs.data, search]);

  const save = useMutation({
    mutationFn: async (target: Target) => {
      const res = await fetch("/api/document-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          documentIds,
          ...(target.kind === "expense" ? { expenseId: target.id } : { workLogId: target.id }),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update links");
      return data as { count: number };
    },
    onSuccess: ({ count }) => {
      const noun = count === 1 ? "file" : "files";
      toast.success(mode === "link" ? `Linked ${count} ${noun}` : `Unlinked ${count} ${noun}`);
      qc.invalidateQueries({ queryKey: ["documents"] });
      qc.invalidateQueries({ queryKey: ["expenses"] });
      qc.invalidateQueries({ queryKey: ["daily-logs"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      setPicked(null);
      setSearch("");
      onOpenChange(false);
      onDone();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const targets = tab === "expense" ? expenseTargets : logTargets;
  const loading = tab === "expense" ? expenses.isLoading : logs.isLoading;
  const noun = documentIds.length === 1 ? "file" : "files";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setPicked(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[85dvh] flex-col gap-3 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{mode === "link" ? `Link ${documentIds.length} ${noun} to…` : `Unlink ${documentIds.length} ${noun} from…`}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Record type">
          {(["expense", "log"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => { setTab(key); setPicked(null); }}
              className={cn("min-h-10 rounded-lg text-sm font-medium transition-colors", tab === key ? "bg-white shadow-sm" : "text-muted-foreground")}
            >
              {key === "expense" ? "Expense" : "Work log"}
            </button>
          ))}
        </div>
        <Input className="min-h-11" placeholder={tab === "expense" ? "Search category, amount or note" : "Search date or work done"} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search records" />

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-10"><Spinner /></div>
          ) : targets.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nothing matches.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {targets.map((target) => {
                const selected = picked?.id === target.id;
                return (
                  <li key={target.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPicked(target)}
                      className={cn("flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors", selected ? "border-primary bg-primary/10" : "hover:bg-muted")}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{target.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{target.detail}</span>
                      </span>
                      {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" className="min-h-11" disabled={!picked || save.isPending} onClick={() => picked && save.mutate(picked)}>
            {save.isPending && <Spinner />}
            {mode === "link" ? "Link files" : "Unlink files"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
