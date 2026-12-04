"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail, MessageCircle, Phone, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CardSkeleton, Spinner } from "@/components/ui/spinner";
import { ClaudeHint } from "@/components/claude-hint";
import { CONTACT_ROLES, CONTACT_ROLE_LABELS, EXPENSE_CATEGORY_LABELS, type ContactRole, type ExpenseCategory } from "@/lib/constants";
import { formatDate, formatInr } from "@/lib/format";

type Contact = { id: string; name: string; company: string | null; role: string; phone: string | null; altPhone: string | null; email: string | null; notes: string | null; tags: string[] };
type ContactDetail = Contact & { expenses: { id: string; amount: string; date: string; category: string; paymentStatus: string; notes: string | null }[] };

const ROLE_COLORS: Record<string, string> = { architect: "bg-violet-100 text-violet-800", contractor: "bg-orange-100 text-orange-800", labour: "bg-amber-100 text-amber-800", vendor: "bg-sky-100 text-sky-800", govt: "bg-emerald-100 text-emerald-800", other: "bg-stone-100 text-stone-700" };
const whatsapp = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}`;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export default function ContactsPage() {
  const [role, setRole] = useState("");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["contacts"], queryFn: async () => {
    const res = await fetch("/api/contacts");
    if (!res.ok) throw new Error("Could not load contacts");
    return (await res.json()) as Contact[];
  } });

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (list.data ?? [])
      .filter((c) => (!role || c.role === role) && (!needle || [c.name, c.company, c.phone, c.email, c.notes, ...c.tags].some((v) => v?.toLowerCase().includes(needle))))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [list.data, role, q]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Contacts</h1>
        <p className="text-sm text-muted-foreground">Architect, contractor, labour and vendors. Tap to call or message.</p>
      </div>
      <ClaudeHint example="Add Suresh, vendor for blocks, jelly and M-sand, phone 98450 12345" />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input className="min-h-11 bg-white pl-9" placeholder="Search name, company, phone or tag" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search contacts" />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        <Button size="sm" className="min-h-9 shrink-0" variant={role === "" ? "default" : "outline"} onClick={() => setRole("")}>All</Button>
        {CONTACT_ROLES.map((r) => <Button key={r} size="sm" className="min-h-9 shrink-0" variant={role === r ? "default" : "outline"} onClick={() => setRole(r)}>{CONTACT_ROLE_LABELS[r]}</Button>)}
      </div>

      {list.isLoading ? <CardSkeleton rows={4} /> : list.isError ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive" role="alert">Could not load contacts.</p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center"><p className="font-medium">{list.data?.length ? "Nobody matches" : "No contacts yet"}</p></div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((c) => (
            <li key={c.id} className="flex flex-col gap-3 rounded-2xl border bg-white p-4 shadow-sm">
              <button type="button" onClick={() => setDetail(c.id)} className="flex items-center gap-3 text-left">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-sm font-semibold text-white">{initials(c.name)}</span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{c.company || c.phone || "—"}</span>
                </span>
                <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${ROLE_COLORS[c.role] ?? ROLE_COLORS.other}`}>{CONTACT_ROLE_LABELS[c.role as ContactRole] ?? c.role}</span>
              </button>
              {c.tags.length > 0 && <p className="flex flex-wrap gap-1">{c.tags.map((t) => <span key={t} className="rounded-full bg-secondary px-2 py-0.5 text-[11px]">{t}</span>)}</p>}
              <div className="mt-auto grid grid-cols-3 gap-2">
                {c.phone ? <a href={`tel:${c.phone}`} className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg bg-primary text-sm font-medium text-primary-foreground" aria-label={`Call ${c.name}`}><Phone className="size-4" /> Call</a> : <span />}
                {c.phone ? <a href={whatsapp(c.phone)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg bg-emerald-600 text-sm font-medium text-white" aria-label={`WhatsApp ${c.name}`}><MessageCircle className="size-4" /> Chat</a> : <span />}
                {c.email ? <a href={`mailto:${c.email}`} className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border text-sm font-medium" aria-label={`Email ${c.name}`}><Mail className="size-4" /> Mail</a> : <span />}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ContactDetailDialog id={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

function ContactDetailDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ["contact", id], enabled: Boolean(id), queryFn: async () => (await (await fetch(`/api/contacts/${id}`)).json()) as ContactDetail });
  const d = q.data;
  // Paid is what was spent; due is still owed. Shown apart, never added together.
  const paid = (d?.expenses ?? []).filter((e) => e.paymentStatus === "paid").reduce((s, e) => s + Number(e.amount), 0);
  const due = (d?.expenses ?? []).filter((e) => e.paymentStatus === "due").reduce((s, e) => s + Number(e.amount), 0);
  return (
    <Dialog open={Boolean(id)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{d?.name ?? "Contact"}</DialogTitle></DialogHeader>
        {q.isLoading ? <div className="flex justify-center py-6"><Spinner /></div> : d && (
          <div className="flex flex-col gap-4 text-sm">
            <dl className="grid grid-cols-2 gap-2">
              <div><dt className="text-muted-foreground">Role</dt><dd>{CONTACT_ROLE_LABELS[d.role as ContactRole] ?? d.role}</dd></div>
              <div><dt className="text-muted-foreground">Company</dt><dd>{d.company || "—"}</dd></div>
              <div><dt className="text-muted-foreground">Phone</dt><dd>{d.phone || "—"}{d.altPhone ? ` · ${d.altPhone}` : ""}</dd></div>
              <div><dt className="text-muted-foreground">Email</dt><dd className="truncate">{d.email || "—"}</dd></div>
            </dl>
            {d.notes && <p className="whitespace-pre-wrap rounded-xl bg-muted/50 p-3">{d.notes}</p>}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-emerald-50 p-3"><p className="text-xs text-muted-foreground">Paid to them</p><p className="text-lg font-semibold">{formatInr(paid)}</p></div>
              <div className="rounded-xl bg-amber-50 p-3"><p className="text-xs text-muted-foreground">Still due</p><p className="text-lg font-semibold">{formatInr(due)}</p></div>
            </div>
            <ul className="flex flex-col divide-y">
              {(d.expenses ?? []).map((e) => (
                <li key={e.id} className="flex justify-between gap-2 py-2">
                  <span className="min-w-0"><span className="block">{EXPENSE_CATEGORY_LABELS[e.category as ExpenseCategory] ?? e.category}</span><span className="block truncate text-xs text-muted-foreground">{formatDate(e.date)}{e.notes ? ` · ${e.notes}` : ""}</span></span>
                  <span className={`shrink-0 font-medium ${e.paymentStatus === "due" ? "text-amber-800" : ""}`}>{formatInr(e.amount)}</span>
                </li>
              ))}
              {!d.expenses?.length && <li className="py-3 text-muted-foreground">No payments recorded.</li>}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
