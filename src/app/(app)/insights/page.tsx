"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CardSkeleton } from "@/components/ui/spinner";
import { ClaudeHint } from "@/components/claude-hint";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, PAYMENT_MODE_LABELS } from "@/lib/constants";
import { formatInr, formatMonthLabel, lastNMonths, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";

const ChartBox = () => <div className="h-56 animate-pulse rounded-xl bg-stone-100" />;
const CumulativeSpend = dynamic(() => import("@/components/charts/insight-charts").then((m) => m.CumulativeSpend), { ssr: false, loading: ChartBox });
const MonthlyBars = dynamic(() => import("@/components/charts/insight-charts").then((m) => m.MonthlyBars), { ssr: false, loading: ChartBox });
const ModeDonut = dynamic(() => import("@/components/charts/insight-charts").then((m) => m.ModeDonut), { ssr: false, loading: ChartBox });

type Expense = { id: string; amount: string; category: string; date: string; contactId: string | null; paymentMode: string | null; paymentStatus: string; receiptDocuments?: unknown[] };
type Settings = { projectName: string; budgetTotal: number | null; budgetByCategory: Record<string, number> };
type Contact = { id: string; name: string };

export default function InsightsPage() {
  const expenses = useQuery({ queryKey: ["expenses", ""], queryFn: async () => (await (await fetch("/api/expenses")).json()) as { items: Expense[] } });
  const settings = useQuery({ queryKey: ["settings"], queryFn: async () => (await (await fetch("/api/settings")).json()) as Settings });
  const contacts = useQuery({ queryKey: ["contacts"], queryFn: async () => (await (await fetch("/api/contacts")).json()) as Contact[] });

  const model = useMemo(() => {
    const rows = expenses.data?.items ?? [];
    const paid = rows.filter((e) => e.paymentStatus === "paid");
    const due = rows.filter((e) => e.paymentStatus === "due");
    const sum = (list: Expense[]) => list.reduce((s, e) => s + Number(e.amount), 0);
    const totalPaid = sum(paid);

    // Running total of paid money, one point per day with a payment.
    const byDay = new Map<string, number>();
    for (const e of paid) byDay.set(e.date, (byDay.get(e.date) ?? 0) + Number(e.amount));
    const cumulative = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).reduce<{ date: string; total: number }[]>(
      (points, [date, amount]) => [...points, { date, total: (points.at(-1)?.total ?? 0) + amount }], []);

    const months = lastNMonths(12);
    const monthly = months.map((m) => ({
      label: formatMonthLabel(m).slice(0, 3),
      paid: sum(paid.filter((e) => e.date.startsWith(m))),
      due: sum(due.filter((e) => e.date.startsWith(m))),
    }));

    const budgets = settings.data?.budgetByCategory ?? {};
    const categories = EXPENSE_CATEGORIES.map((c) => ({ key: c, label: EXPENSE_CATEGORY_LABELS[c], paid: sum(paid.filter((e) => e.category === c)), budget: budgets[c] ?? null }))
      .filter((c) => c.paid > 0 || c.budget)
      .sort((a, b) => b.paid - a.paid);

    const modes = new Map<string, number>();
    for (const e of paid) {
      const name = e.paymentMode ? PAYMENT_MODE_LABELS[e.paymentMode as keyof typeof PAYMENT_MODE_LABELS] ?? e.paymentMode : "Not set";
      modes.set(name, (modes.get(name) ?? 0) + Number(e.amount));
    }

    const names = new Map((Array.isArray(contacts.data) ? contacts.data : []).map((c) => [c.id, c.name]));
    const payees = new Map<string, number>();
    for (const e of paid) {
      const name = e.contactId ? names.get(e.contactId) ?? "Unknown contact" : "No payee recorded";
      payees.set(name, (payees.get(name) ?? 0) + Number(e.amount));
    }

    const today = todayIso();
    const first = cumulative[0]?.date;
    const days = first ? Math.max(1, Math.round((Date.parse(today) - Date.parse(first)) / 86_400_000) + 1) : 0;
    const budget = settings.data?.budgetTotal ?? null;
    const perMonth = days ? (totalPaid / days) * 30.4 : 0;

    return {
      totalPaid,
      totalDue: sum(due),
      budget,
      left: budget != null ? budget - totalPaid : null,
      perMonth,
      runway: budget != null && perMonth > 0 ? Math.max(0, (budget - totalPaid) / perMonth) : null,
      receiptShare: paid.length ? paid.filter((e) => e.receiptDocuments?.length).length / paid.length : 0,
      cumulative,
      monthly,
      categories,
      modes: [...modes.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
      payees: [...payees.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 8),
    };
  }, [expenses.data, settings.data, contacts.data]);

  if (expenses.isLoading || settings.isLoading) return <CardSkeleton rows={6} />;
  if (expenses.isError) return <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive" role="alert">Could not load expenses.</p>;

  const usedPct = model.budget ? Math.min(100, (model.totalPaid / model.budget) * 100) : 0;
  const maxPayee = model.payees[0]?.value ?? 1;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Insights</h1>
        <p className="text-sm text-muted-foreground">Where the money has gone, and how fast. Only paid amounts count as spent.</p>
      </div>
      <ClaudeHint example="Set the plumbing budget to ₹5,00,000" />

      <section className="overflow-hidden rounded-2xl bg-zinc-950 p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-zinc-400">Paid so far</p>
            <p className="text-3xl font-semibold tracking-tight">{formatInr(model.totalPaid)}</p>
          </div>
          <p className="text-sm text-zinc-300">{model.budget ? `${Math.round(usedPct)}% of ${formatInr(model.budget)}` : "No total budget set"}</p>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10"><div className={cn("h-full rounded-full", usedPct >= 100 ? "bg-red-500" : "bg-amber-500")} style={{ width: `${usedPct}%` }} /></div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Mini label="Still due" value={formatInr(model.totalDue)} />
          <Mini label="Budget left" value={model.left != null ? formatInr(model.left) : "—"} />
          <Mini label="Pace" value={`${formatInr(model.perMonth)}/mo`} />
          <Mini label="Runway" value={model.runway != null ? `${model.runway.toFixed(1)} months` : "—"} />
        </div>
      </section>

      <Card className="rounded-2xl"><CardHeader><CardTitle className="text-base">Paid over time</CardTitle></CardHeader><CardContent>
        {model.cumulative.length ? <CumulativeSpend data={model.cumulative} budget={model.budget} /> : <p className="text-sm text-muted-foreground">No paid expenses yet.</p>}
      </CardContent></Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="rounded-2xl"><CardHeader><CardTitle className="text-base">Last 12 months</CardTitle></CardHeader><CardContent><MonthlyBars data={model.monthly} /><p className="mt-2 text-xs text-muted-foreground">Brown is paid, yellow is still due.</p></CardContent></Card>
        <Card className="rounded-2xl"><CardHeader><CardTitle className="text-base">How it was paid</CardTitle></CardHeader><CardContent>
          <ModeDonut data={model.modes} />
          <ul className="mt-2 grid grid-cols-2 gap-1 text-xs">{model.modes.map((m) => <li key={m.name} className="flex justify-between gap-2"><span className="text-muted-foreground">{m.name}</span><span className="font-medium">{formatInr(m.value)}</span></li>)}</ul>
        </CardContent></Card>
      </div>

      <Card className="rounded-2xl"><CardHeader><CardTitle className="text-base">Categories against budget</CardTitle></CardHeader><CardContent className="flex flex-col gap-3">
        {model.categories.length === 0 && <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>}
        {model.categories.map((c) => {
          const pct = c.budget ? (c.paid / c.budget) * 100 : null;
          return (
            <div key={c.key}>
              <div className="flex items-baseline justify-between gap-2 text-sm"><span className="font-medium">{c.label}</span><span className="text-muted-foreground">{formatInr(c.paid)}{c.budget ? ` of ${formatInr(c.budget)}` : " · no budget"}</span></div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-stone-100"><div className={cn("h-full rounded-full", pct == null ? "bg-stone-400" : pct >= 100 ? "bg-red-500" : pct >= 85 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${pct == null ? 100 : Math.min(100, pct)}%` }} /></div>
            </div>
          );
        })}
      </CardContent></Card>

      <Card className="rounded-2xl"><CardHeader><CardTitle className="text-base">Top payees</CardTitle></CardHeader><CardContent className="flex flex-col gap-2">
        {model.payees.map((p) => (
          <div key={p.name}>
            <div className="flex justify-between gap-2 text-sm"><span className="truncate">{p.name}</span><span className="shrink-0 font-medium">{formatInr(p.value)}</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-stone-100"><div className="h-full rounded-full bg-primary/70" style={{ width: `${(p.value / maxPayee) * 100}%` }} /></div>
          </div>
        ))}
        <p className="pt-1 text-xs text-muted-foreground">{Math.round(model.receiptShare * 100)}% of paid expenses have a bill attached.</p>
      </CardContent></Card>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-white/5 p-3"><p className="text-xs text-zinc-400">{label}</p><p className="mt-1 truncate text-base font-semibold">{value}</p></div>;
}

