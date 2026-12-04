"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, CheckSquare, FileText, Images, Search, Settings, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardSkeleton } from "@/components/ui/spinner";
import { ClaudeHint } from "@/components/claude-hint";
import { formatInr } from "@/lib/format";

const trackers = {
  decisions: { title: "Wrong spending", subtitle: "What went wrong, so it is not repeated.", columns: ["where", "amount", "reason", "lesson"] },
  savings: { title: "Savings", subtitle: "Estimate, actual cost and money saved.", columns: ["description", "estimated", "actual", "totalSavings"] },
  learnings: { title: "Learning", subtitle: "Small lessons from site, people and purchases.", columns: ["title", "area", "description"] },
  quotations: { title: "Quotations", subtitle: "Vendor quotes and the final decision.", columns: ["category", "vendor", "finalQuotation", "quoteBasis", "unit", "taxTerms", "transportTerms", "status"] },
} as const;
type Tracker = keyof typeof trackers;
type Row = { id: string; title: string; data: Record<string, string | number | null> };

const LABELS: Record<string, string> = { where: "Where", amount: "Amount", reason: "Reason", lesson: "Lesson", title: "Title", area: "Area", description: "Description", estimated: "Estimated", actual: "Actual", totalSavings: "Saved", category: "Category", vendor: "Vendor", finalQuotation: "Final quote", quoteBasis: "Rate or total", unit: "Unit", taxTerms: "Tax", transportTerms: "Transport", status: "Status" };
const MONEY = new Set(["amount", "estimated", "actual", "totalSavings", "finalQuotation"]);
const LINKS = [
  { href: "/gallery", label: "Gallery", icon: Images },
  { href: "/insights", label: "Insights", icon: BarChart3 },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
];

const show = (field: string, value: string | number | null | undefined) =>
  value === null || value === undefined || value === "" ? "—" : MONEY.has(field) ? formatInr(Number(value)) : String(value);

export default function MorePage() {
  const [tracker, setTracker] = useState<Tracker>("decisions");
  const [search, setSearch] = useState("");
  const config = trackers[tracker];
  const list = useQuery({ queryKey: ["tracker", tracker], queryFn: async () => {
    const res = await fetch(`/api/trackers?tracker=${tracker}`);
    if (!res.ok) throw new Error("Could not load entries");
    return (await res.json()) as Row[];
  } });
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (list.data ?? []).filter((r) => !needle || JSON.stringify(r).toLowerCase().includes(needle));
  }, [list.data, search]);
  const total = tracker === "savings" ? rows.reduce((s, r) => s + Number(r.data.totalSavings ?? 0), 0) : tracker === "decisions" ? rows.reduce((s, r) => s + Number(r.data.amount ?? 0), 0) : null;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">More</h1>
      <nav className="grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="More screens">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="flex flex-col items-center gap-1.5 rounded-2xl border bg-white p-3 text-xs font-medium shadow-sm transition-colors hover:bg-stone-50">
            <l.icon className="size-5 text-primary" aria-hidden="true" />{l.label}
          </Link>
        ))}
      </nav>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Trackers</h2>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(Object.keys(trackers) as Tracker[]).map((key) => (
            <Button key={key} className="min-h-10 shrink-0" variant={tracker === key ? "default" : "outline"} onClick={() => { setTracker(key); setSearch(""); }}>{trackers[key].title}</Button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{config.subtitle}{total !== null && rows.length ? ` Total: ${formatInr(total)}.` : ""}</p>
        <ClaudeHint example={tracker === "quotations" ? "Add a quotation: Ravi Steel, TMT 8mm, ₹68/kg incl. GST, transport extra, pending" : "Add a learning: always check cover blocks before the concrete pour"} />
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="min-h-11 bg-white pl-9" placeholder={`Search ${config.title.toLowerCase()}`} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {list.isLoading ? <CardSkeleton rows={3} /> : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No entries yet.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {rows.map((row) => (
              <li key={row.id} className="rounded-2xl border bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold">{row.title}</p>
                  {row.data.status && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${row.data.status === "Selected" ? "bg-emerald-100 text-emerald-800" : row.data.status === "Rejected" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{row.data.status}</span>}
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                  {config.columns.filter((c) => c !== "status").map((field) => (
                    <div key={field} className={["reason", "lesson", "description"].includes(field) ? "col-span-2" : ""}>
                      <dt className="text-xs text-muted-foreground">{LABELS[field]}</dt>
                      <dd className="whitespace-pre-wrap">{show(field, row.data[field])}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
