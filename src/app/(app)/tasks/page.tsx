"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CardSkeleton } from "@/components/ui/spinner";
import { ClaudeHint } from "@/components/claude-hint";
import { addDays, formatDate, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";

type Task = { id: string; title: string; dueDate: string | null; goalLabel: string | null; status: string; priority: string; notes: string | null; completedAt: string | null; createdAt: string };

const PRIORITY = { urgent: "bg-red-100 text-red-800", high: "bg-orange-100 text-orange-800", normal: "", low: "bg-stone-100 text-stone-600" } as Record<string, string>;

export default function TasksPage() {
  const [search, setSearch] = useState("");
  const [showDone, setShowDone] = useState(false);
  const list = useQuery({ queryKey: ["tasks"], queryFn: async () => {
    const res = await fetch("/api/tasks");
    if (!res.ok) throw new Error("Could not load tasks");
    return (await res.json()) as Task[];
  } });

  const groups = useMemo(() => {
    const today = todayIso();
    const weekEnd = addDays(today, 7);
    const needle = search.trim().toLowerCase();
    const tasks = (list.data ?? []).filter((t) => !needle || [t.title, t.goalLabel, t.notes].some((v) => v?.toLowerCase().includes(needle)));
    const open = tasks.filter((t) => t.status !== "done").sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
    return {
      overdue: open.filter((t) => t.dueDate && t.dueDate < today),
      week: open.filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= weekEnd),
      later: open.filter((t) => t.dueDate && t.dueDate > weekEnd),
      undated: open.filter((t) => !t.dueDate),
      done: tasks.filter((t) => t.status === "done").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    };
  }, [list.data, search]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tasks</h1>
        <p className="text-sm text-muted-foreground">What is planned, what is late, and what got done.</p>
      </div>
      <ClaudeHint example="Add a high-priority task: engineer to check column laps before shuttering, due Friday" />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input className="min-h-11 bg-white pl-9" placeholder="Search tasks" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search tasks" />
      </div>
      {list.isLoading ? <CardSkeleton rows={5} /> : list.isError ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive" role="alert">Could not load tasks.</p>
      ) : (
        <>
          <Group title="Overdue" tone="red" tasks={groups.overdue} />
          <Group title="Due this week" tone="amber" tasks={groups.week} />
          <Group title="Later" tasks={groups.later} />
          <Group title="No date" tasks={groups.undated} />
          <section>
            <button type="button" onClick={() => setShowDone((v) => !v)} className="text-sm font-semibold text-muted-foreground underline-offset-2 hover:underline" aria-expanded={showDone}>
              {showDone ? "Hide" : "Show"} completed ({groups.done.length})
            </button>
            {showDone && <ul className="mt-2 flex flex-col gap-2">{groups.done.map((t) => <TaskRow key={t.id} task={t} />)}</ul>}
          </section>
        </>
      )}
    </div>
  );
}

function Group({ title, tasks, tone }: { title: string; tasks: Task[]; tone?: "red" | "amber" }) {
  if (!tasks.length) return null;
  return (
    <section>
      <h2 className={cn("mb-2 text-sm font-semibold", tone === "red" ? "text-red-700" : tone === "amber" ? "text-amber-800" : "text-muted-foreground")}>{title} · {tasks.length}</h2>
      <ul className="flex flex-col gap-2">{tasks.map((t) => <TaskRow key={t.id} task={t} overdue={tone === "red"} />)}</ul>
    </section>
  );
}

function TaskRow({ task, overdue }: { task: Task; overdue?: boolean }) {
  const done = task.status === "done";
  return (
    <li className={cn("flex items-start gap-3 rounded-2xl border bg-white p-3 shadow-sm", overdue && "border-red-200", done && "bg-emerald-50/60 shadow-none")}>
      {done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-label="Done" /> : <Circle className={cn("mt-0.5 size-5 shrink-0", overdue ? "text-red-500" : "text-stone-300")} aria-label="Open" />}
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium", done && "text-muted-foreground line-through decoration-emerald-600/50")}>{task.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {done ? <span>Completed {formatDate(task.completedAt ?? task.dueDate)}</span> : <span className={cn(overdue && "font-medium text-red-700")}>{task.dueDate ? `Due ${formatDate(task.dueDate)}` : "No due date"}</span>}
          {task.goalLabel && <span className="rounded-full bg-secondary px-2 py-0.5">{task.goalLabel}</span>}
          {PRIORITY[task.priority] && <span className={cn("rounded-full px-2 py-0.5 font-medium capitalize", PRIORITY[task.priority])}>{task.priority}</span>}
        </p>
        {task.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{task.notes}</p>}
      </div>
    </li>
  );
}
