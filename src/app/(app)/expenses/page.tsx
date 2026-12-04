"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Download, Paperclip, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CardSkeleton } from "@/components/ui/spinner";
import { FileViewer } from "@/components/file-viewer";
import { ClaudeHint } from "@/components/claude-hint";
import { formatDate, formatInr, formatMonthLabel } from "@/lib/format";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, PAYMENT_MODE_LABELS, type ExpenseCategory } from "@/lib/constants";
import { cn } from "@/lib/utils";

type ReceiptDocument = { id: string; name: string; driveFileId: string; mimeType: string | null; webViewLink: string | null };
type Expense = {
  id: string;
  amount: string;
  category: string;
  date: string;
  contactId: string | null;
  paymentMode: string | null;
  paymentStatus: string;
  dueDate: string | null;
  notes: string | null;
  receiptDocuments?: ReceiptDocument[];
};
type Contact = { id: string; name: string };

const label = (c: string) => EXPENSE_CATEGORY_LABELS[c as ExpenseCategory] ?? c;

function ExpensesInner() {
  const params = useSearchParams();
  const [category, setCategory] = useState(params.get("category") ?? "");
  const [status, setStatus] = useState<"all" | "paid" | "due">("all");
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<Expense | null>(null);

  const list = useQuery({
    queryKey: ["expenses", ""],
    queryFn: async () => {
      const res = await fetch("/api/expenses");
      if (!res.ok) throw new Error("Could not load expenses");
      return (await res.json()) as { items: Expense[] };
    },
  });
  const contacts = useQuery({
    queryKey: ["contacts"],
    queryFn: async () => (await (await fetch("/api/contacts")).json()) as Contact[],
  });
  const names = useMemo(() => new Map((Array.isArray(contacts.data) ? contacts.data : []).map((c) => [c.id, c.name])), [contacts.data]);

  const all = useMemo(() => list.data?.items ?? [], [list.data]);
  const months = useMemo(() => [...new Set(all.map((e) => e.date.slice(0, 7)))].sort().reverse(), [all]);
  const items = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return all.filter((e) => {
      if (category && e.category !== category) return false;
      if (status !== "all" && e.paymentStatus !== status) return false;
      if (month && !e.date.startsWith(month)) return false;
      if (!needle) return true;
      return [label(e.category), e.notes, e.paymentMode, e.contactId ? names.get(e.contactId) : null, String(Math.round(Number(e.amount)))].some((v) => v?.toLowerCase().includes(needle));
    });
  }, [all, category, status, month, search, names]);

  // Paid is spend; due is money still owed. They are never added together as "spent".
  const summary = useMemo(() => {
    let paid = 0, due = 0, withReceipt = 0;
    for (const e of items) {
      if (e.paymentStatus === "paid") paid += Number(e.amount);
      else if (e.paymentStatus === "due") due += Number(e.amount);
      if (e.receiptDocuments?.length) withReceipt += 1;
    }
    return { paid, due, withReceipt };
  }, [items]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Expenses</h1>
          <p className="text-sm text-muted-foreground">Every payment and amount still due, with its bills.</p>
        </div>
        <a href="/api/expenses/export" className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-3 text-sm font-medium"><Download className="size-4" /> CSV</a>
      </div>

      <ClaudeHint example="Add ₹4,250 steel paid by UPI to Ravi today, and attach the estimate photo as the receipt" />

      <div className="grid grid-cols-3 gap-2">
        <Summary label="Paid" value={formatInr(summary.paid)} tone="green" />
        <Summary label="Due" value={formatInr(summary.due)} tone={summary.due ? "amber" : undefined} />
        <Summary label="With a bill" value={`${summary.withReceipt}/${items.length}`} />
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="min-h-11 bg-white pl-9" placeholder="Search payee, note, amount" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search expenses" />
        </div>
        <select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} className="min-h-11 rounded-lg border bg-white px-3 text-sm">
          <option value="">All months</option>
          {months.map((m) => <option key={m} value={m}>{formatMonthLabel(m)}</option>)}
        </select>
        <div className="inline-flex rounded-xl border bg-white p-1" role="group" aria-label="Status">
          {(["all", "paid", "due"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={cn("min-h-9 rounded-lg px-3 text-sm capitalize", status === s ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{s}</button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Categories">
        <Button size="sm" variant={category === "" ? "default" : "outline"} className="min-h-9 shrink-0" onClick={() => setCategory("")}>All</Button>
        {EXPENSE_CATEGORIES.map((c) => <Button key={c} size="sm" variant={category === c ? "default" : "outline"} className="min-h-9 shrink-0" onClick={() => setCategory(c)}>{EXPENSE_CATEGORY_LABELS[c]}</Button>)}
      </div>

      {list.isLoading ? (
        <CardSkeleton rows={6} />
      ) : list.isError ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive" role="alert">Could not load expenses. Check your connection and try again.</p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center"><p className="font-medium">{all.length ? "Nothing matches these filters" : "No expenses yet"}</p></div>
      ) : (
        <>
          <ul className="flex flex-col gap-2 md:hidden">
            {items.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => setDetail(e)} className={cn("flex w-full items-center justify-between gap-3 rounded-2xl border bg-white p-3 text-left shadow-sm", e.paymentStatus === "due" && "border-amber-200 bg-amber-50")}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{label(e.category)}{e.contactId && names.get(e.contactId) ? <span className="font-normal text-muted-foreground"> · {names.get(e.contactId)}</span> : null}</span>
                    <span className="block truncate text-xs text-muted-foreground">{formatDate(e.date)}{e.notes ? ` · ${e.notes}` : ""}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={cn("block font-semibold", e.paymentStatus === "due" && "text-amber-800")}>{formatInr(e.amount)}</span>
                    <span className="flex items-center justify-end gap-1 text-[11px] text-muted-foreground">{e.paymentStatus === "due" ? "Due" : "Paid"}{e.receiptDocuments?.length ? <Paperclip className="size-3" aria-label="Has a bill" /> : null}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border bg-white shadow-sm md:block">
            <table className="w-full text-sm">
              <thead className="border-b bg-stone-50 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Payee · note</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Amount</th><th className="w-10" /></tr></thead>
              <tbody>
                {items.map((e) => (
                  <tr key={e.id} onClick={() => setDetail(e)} className={cn("cursor-pointer border-b last:border-0", e.paymentStatus === "due" ? "bg-amber-50/70" : "hover:bg-stone-50")}>
                    <td className="whitespace-nowrap px-4 py-3">{formatDate(e.date)}</td>
                    <td className="px-4 py-3 font-medium">{label(e.category)}</td>
                    <td className="max-w-[22rem] truncate px-4 py-3 text-muted-foreground">{[e.contactId ? names.get(e.contactId) : null, e.notes].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-4 py-3"><span className={cn("rounded-full px-2 py-1 text-xs font-medium", e.paymentStatus === "due" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700")}>{e.paymentStatus === "due" ? `Due${e.dueDate ? ` · ${formatDate(e.dueDate)}` : ""}` : "Paid"}</span></td>
                    <td className="px-4 py-3 text-right font-semibold">{formatInr(e.amount)}</td>
                    <td className="px-2 text-muted-foreground">{e.receiptDocuments?.length ? <Paperclip className="size-4" aria-label="Has a bill" /> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Dialog open={Boolean(detail)} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>Expense details</DialogTitle></DialogHeader>
          {detail && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[["Amount", formatInr(detail.amount, true)], ["Category", label(detail.category)], ["Date", formatDate(detail.date)], ["Status", detail.paymentStatus === "due" ? "Due" : "Paid"]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="mt-1 font-semibold">{v}</p></div>
                ))}
              </div>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Payee</dt><dd>{detail.contactId ? names.get(detail.contactId) ?? "—" : "—"}</dd></div>
                <div><dt className="text-muted-foreground">Payment mode</dt><dd>{detail.paymentMode ? PAYMENT_MODE_LABELS[detail.paymentMode as keyof typeof PAYMENT_MODE_LABELS] ?? detail.paymentMode : "—"}</dd></div>
                {detail.dueDate && <div><dt className="text-muted-foreground">Due date</dt><dd>{formatDate(detail.dueDate)}</dd></div>}
                <div className="sm:col-span-2"><dt className="text-muted-foreground">Notes</dt><dd className="whitespace-pre-wrap">{detail.notes || "—"}</dd></div>
              </dl>
              <div className="border-t pt-4">
                <p className="mb-3 text-sm font-semibold">Bills and receipts ({detail.receiptDocuments?.length ?? 0})</p>
                {detail.receiptDocuments?.length ? (
                  <div className="flex flex-col gap-4">{detail.receiptDocuments.map((doc) => <div key={doc.id}><p className="mb-2 text-sm text-muted-foreground">{doc.name}</p><FileViewer doc={doc} /></div>)}</div>
                ) : (
                  <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No bill attached. Ask Claude to attach one from Documents.</p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Summary({ label, value, tone }: { label: string; value: string; tone?: "green" | "amber" }) {
  return (
    <div className={cn("rounded-2xl border bg-white p-3 shadow-sm", tone === "green" && "border-emerald-200 bg-emerald-50", tone === "amber" && "border-amber-200 bg-amber-50")}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold tracking-tight">{value}</p>
    </div>
  );
}

export default function ExpensesPage() {
  return <Suspense><ExpensesInner /></Suspense>;
}
