"use client";

import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Download, Eye, Grid3x3, List, MessageCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DOC_CATEGORIES, DOC_CATEGORY_LABELS, type DocCategory } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { FileViewer } from "@/components/file-viewer";
import { CardSkeleton, Spinner } from "@/components/ui/spinner";
import { DocumentGrid } from "@/components/document-grid";
import { ClaudeHint } from "@/components/claude-hint";
import type { OrganizeDoc } from "@/lib/document-organize";

type Doc = OrganizeDoc & { driveFileId: string; thumbnailUrl: string | null; webViewLink: string | null };
type FilterKind = "all" | "unlinked" | "untagged" | "duplicates" | "stage";
type PageFilter = { kind: FilterKind; stage?: string };
type Facets = { total: number; unlinked: number; untagged: number; duplicates: number; withoutPreview: number; stages: { stage: string; count: number }[] };

const PAGE_SIZE = 60;
const VIEW_KEY = "documents-view";

export default function DocumentsPage() {
  const qc = useQueryClient();
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [filter, setFilter] = useState<PageFilter>({ kind: "all" });
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState<Doc | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewsBusy, setPreviewsBusy] = useState(false);

  useEffect(() => {
    try {
      // Reading the saved preference is the one place the view is set after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem(VIEW_KEY) === "list") setView("list");
    } catch {
      /* default view */
    }
  }, []);
  const chooseView = (next: "grid" | "list") => {
    setView(next);
    try { window.localStorage.setItem(VIEW_KEY, next); } catch { /* not persisted */ }
  };
  const reset = () => setPage(0);

  const list = useQuery({
    queryKey: ["documents", "page", category, q, filter.kind, filter.stage ?? "", page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE), filter: filter.kind });
      if (category) params.set("category", category);
      if (q) params.set("q", q);
      if (filter.stage) params.set("stage", filter.stage);
      const res = await fetch(`/api/documents?${params}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load Documents");
      return data as { items: Doc[]; total: number };
    },
  });
  const facets = useQuery({
    queryKey: ["documents", "facets"],
    queryFn: async () => {
      const res = await fetch("/api/documents/facets");
      if (!res.ok) throw new Error("Could not load counts");
      return (await res.json()) as Facets;
    },
  });

  const docs = useMemo(() => list.data?.items ?? [], [list.data]);
  const total = list.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const duplicates = useMemo(() => new Set(docs.filter((d) => d.isDuplicate).map((d) => d.id)), [docs]);
  const previewIndex = preview ? docs.findIndex((d) => d.id === preview.id) : -1;
  const step = (delta: number) => { const t = docs[previewIndex + delta]; if (previewIndex >= 0 && t) setPreview(t); };

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") { const t = docs[previewIndex + 1]; if (t) setPreview(t); }
      else if (e.key === "ArrowLeft") { const t = docs[previewIndex - 1]; if (t) setPreview(t); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, previewIndex, docs]);

  // Previews are derived images, not project data, so the app can still make them.
  const makePreviews = async () => {
    setPreviewsBusy(true);
    let made = 0;
    try {
      for (let round = 0; round < 40; round += 1) {
        const res = await fetch("/api/document-previews/backfill", { method: "POST" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Preview run failed");
        made += data.processed;
        if (!data.processed || !data.remaining) break;
      }
      toast.success(made ? `Previews made for ${made} photo${made === 1 ? "" : "s"}` : "No new previews were needed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not make previews");
    } finally {
      setPreviewsBusy(false);
      await qc.invalidateQueries({ queryKey: ["documents"] });
    }
  };

  const download = async (doc: Doc) => {
    try {
      setBusyId(doc.id);
      const res = await fetch(`/api/documents/${doc.id}/file?download=1`);
      if (!res.ok) throw new Error("Could not download file");
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = doc.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not download file");
    } finally {
      setBusyId(null);
    }
  };

  const share = async (doc: Doc) => {
    const link = doc.webViewLink || `${window.location.origin}/api/documents/${doc.id}/file`;
    try {
      setBusyId(doc.id);
      if (navigator.share) {
        const res = await fetch(`/api/documents/${doc.id}/file`);
        if (res.ok) {
          const blob = await res.blob();
          const file = new File([blob], doc.name, { type: blob.type || doc.mimeType || "application/octet-stream" });
          if (navigator.canShare?.({ files: [file] })) { await navigator.share({ title: doc.name, files: [file] }); return; }
        }
        await navigator.share({ title: doc.name, url: link });
        return;
      }
      window.open(`https://wa.me/?text=${encodeURIComponent(`${doc.name}\n${link}`)}`, "_blank", "noopener,noreferrer");
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) toast.error("Could not share file");
    } finally {
      setBusyId(null);
    }
  };

  const quick: [FilterKind, string, number | undefined][] = [
    ["all", "Everything", undefined],
    ["unlinked", "Not linked", facets.data?.unlinked],
    ["untagged", "No tags", facets.data?.untagged],
    ["duplicates", "Possible duplicates", facets.data?.duplicates],
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
          <p className="text-sm text-muted-foreground">Drawings, photos, receipts and approvals from Google Drive.</p>
        </div>
        {facets.data && <span className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-medium">{facets.data.total} files</span>}
      </div>

      <ClaudeHint example="Rename the latest sump photo to 2026-11-14_Sump_Plaster and link the Dhanuka bill to the ₹3,000 chemical expense" />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="min-h-11 bg-white pl-9" placeholder="Search name or tag" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} aria-label="Search documents" />
        </div>
        <div className="inline-flex rounded-xl border bg-white p-1" role="group" aria-label="View">
          <button type="button" aria-pressed={view === "grid"} onClick={() => chooseView("grid")} className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-3 text-sm ${view === "grid" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}><Grid3x3 className="size-4" /> Thumbnails</button>
          <button type="button" aria-pressed={view === "list"} onClick={() => chooseView("list")} className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-3 text-sm ${view === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}><List className="size-4" /> List</button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Categories">
        <Button size="sm" className="min-h-9 shrink-0" variant={category === "" ? "default" : "outline"} onClick={() => { setCategory(""); reset(); }}>All</Button>
        {DOC_CATEGORIES.map((c) => (
          <Button key={c} size="sm" className="min-h-9 shrink-0" variant={category === c ? "default" : "outline"} onClick={() => { setCategory(c); reset(); }}>{DOC_CATEGORY_LABELS[c]}</Button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Quick filters">
        {quick.map(([kind, label, count]) => (
          <Button key={kind} size="sm" className="min-h-9 shrink-0" variant={filter.kind === kind ? "default" : "outline"} onClick={() => { setFilter({ kind }); reset(); }}>
            {label}{count ? ` (${count})` : ""}
          </Button>
        ))}
        {(facets.data?.stages ?? []).map(({ stage, count }) => (
          <Button key={stage} size="sm" className="min-h-9 shrink-0" variant={filter.kind === "stage" && filter.stage === stage ? "default" : "outline"} onClick={() => { setFilter({ kind: "stage", stage }); reset(); }}>{stage} · {count}</Button>
        ))}
      </div>

      {(facets.data?.withoutPreview ?? 0) > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white px-4 py-3 text-sm">
          <span>{facets.data!.withoutPreview} photos still need a quick preview, so thumbnails load fast.</span>
          <Button type="button" variant="outline" className="min-h-10" onClick={makePreviews} disabled={previewsBusy}>{previewsBusy && <Spinner />} Make previews</Button>
        </div>
      )}

      {list.isLoading ? (
        <CardSkeleton rows={6} />
      ) : list.isError ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive" role="alert">Could not load Documents. Check your connection and try again.</p>
      ) : docs.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <p className="font-medium">{total === 0 && !q && !category && filter.kind === "all" ? "No documents yet" : "Nothing matches this filter"}</p>
          {filter.kind !== "all" && <Button className="mt-3 min-h-10" variant="outline" onClick={() => { setFilter({ kind: "all" }); reset(); }}>Show everything</Button>}
        </div>
      ) : view === "grid" ? (
        <DocumentGrid docs={docs} duplicates={duplicates} onOpen={(doc) => setPreview(doc as Doc)} />
      ) : (
        <section className="table-shell overflow-x-auto" aria-label="Document files">
          <table className="w-full text-sm">
            <thead><tr><th>File</th><th>Category</th><th>Added</th><th>Links</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {docs.map((doc) => (
                <tr key={doc.id}>
                  <td className="max-w-[24rem] truncate font-medium">
                    <button className="text-left hover:text-primary hover:underline" onClick={() => setPreview(doc)}>{doc.name}</button>
                    {duplicates.has(doc.id) && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-900">Possible duplicate</span>}
                  </td>
                  <td className="text-muted-foreground">{DOC_CATEGORY_LABELS[doc.category as DocCategory] ?? doc.category}</td>
                  <td className="text-muted-foreground">{formatDate(doc.uploadedAt.slice(0, 10))}</td>
                  <td className="text-muted-foreground">{doc.linkCount}</td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <Button variant="outline" size="sm" className="size-11 p-0 lg:h-8 lg:w-auto lg:px-3" onClick={() => setPreview(doc)} aria-label={`View ${doc.name}`}><Eye className="size-3.5" /><span className="hidden lg:inline">View</span></Button>
                      <Button variant="outline" size="sm" className="size-11 p-0 lg:h-8 lg:w-auto lg:px-3" onClick={() => download(doc)} disabled={busyId === doc.id} aria-label={`Download ${doc.name}`}>{busyId === doc.id ? <Spinner /> : <Download className="size-3.5" />}<span className="hidden lg:inline">Download</span></Button>
                      <Button variant="outline" size="sm" className="size-11 p-0 lg:h-8 lg:w-auto lg:px-3" onClick={() => share(doc)} disabled={busyId === doc.id} aria-label={`Share ${doc.name}`}><MessageCircle className="size-3.5" /><span className="hidden lg:inline">Share</span></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {pageCount > 1 && (
        <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0 || list.isFetching}><ChevronLeft className="size-4" /> Previous</Button>
            <span aria-live="polite">Page {page + 1} of {pageCount}</span>
            <Button variant="outline" className="min-h-11" onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))} disabled={page >= pageCount - 1 || list.isFetching}>Next <ChevronRight className="size-4" /></Button>
          </div>
        </nav>
      )}

      <Dialog open={Boolean(preview)} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader><DialogTitle className="pr-8">{preview?.name}</DialogTitle></DialogHeader>
          {preview && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <Button variant="outline" className="min-h-11" onClick={() => step(-1)} disabled={previewIndex <= 0} aria-label="Previous document"><ChevronLeft className="size-4" /> Previous</Button>
                <span className="text-sm text-muted-foreground" aria-live="polite">{previewIndex + 1} of {docs.length}</span>
                <Button variant="outline" className="min-h-11" onClick={() => step(1)} disabled={previewIndex < 0 || previewIndex >= docs.length - 1} aria-label="Next document">Next <ChevronRight className="size-4" /></Button>
              </div>
              <FileViewer doc={preview} />
              <div className="flex flex-wrap gap-2">
                {preview.webViewLink && <a className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm" href={preview.webViewLink} target="_blank" rel="noreferrer">Open in Drive</a>}
                <Button variant="outline" className="min-h-11" onClick={() => download(preview)} disabled={busyId === preview.id}>{busyId === preview.id ? <Spinner /> : <Download className="size-4" />} Download</Button>
                <Button variant="outline" className="min-h-11" onClick={() => share(preview)} disabled={busyId === preview.id}><MessageCircle className="size-4" /> Share file</Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {DOC_CATEGORY_LABELS[preview.category as DocCategory] ?? preview.category} · added {formatDate(preview.uploadedAt.slice(0, 10))} · linked to {preview.linkCount} {preview.linkCount === 1 ? "record" : "records"}
                {preview.tags.length > 0 && ` · ${preview.tags.join(", ")}`}
                {preview.isDuplicate && " · possible duplicate of another file with the same name and size"}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
