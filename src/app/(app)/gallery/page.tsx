"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardSkeleton } from "@/components/ui/spinner";
import { ClaudeHint } from "@/components/claude-hint";
import { DocumentGrid } from "@/components/document-grid";
import { PhotoLightbox } from "@/components/photo-lightbox";
import type { OrganizeDoc } from "@/lib/document-organize";

type Photo = OrganizeDoc & { webViewLink: string | null };
type Facets = { stages: { stage: string; count: number }[] };

const PAGE_SIZE = 48;

export default function GalleryPage() {
  const [page, setPage] = useState(0);
  const [stage, setStage] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  const list = useQuery({
    queryKey: ["documents", "gallery", stage, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams({ category: "photos", limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
      if (stage) { params.set("filter", "stage"); params.set("stage", stage); }
      const res = await fetch(`/api/documents?${params}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load photos");
      return data as { items: Photo[]; total: number };
    },
  });
  const facets = useQuery({
    queryKey: ["documents", "facets"],
    queryFn: async () => (await (await fetch("/api/documents/facets")).json()) as Facets,
  });

  const photos = useMemo(() => list.data?.items ?? [], [list.data]);
  const total = list.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const duplicates = useMemo(() => new Set(photos.filter((p) => p.isDuplicate).map((p) => p.id)), [photos]);
  const chooseStage = (next: string) => { setStage(next); setPage(0); };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Gallery</h1>
          <p className="text-sm text-muted-foreground">Every site photo, newest first. Tap one to view it full screen.</p>
        </div>
        {total > 0 && <span className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-medium">{total} photos</span>}
      </div>

      <ClaudeHint example="Give me an upload link for today's site photos and attach them to today's work log" />

      {(facets.data?.stages.length ?? 0) > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Stages">
          <Button size="sm" className="min-h-9 shrink-0" variant={stage === "" ? "default" : "outline"} onClick={() => chooseStage("")}>All stages</Button>
          {facets.data!.stages.map(({ stage: name, count }) => (
            <Button key={name} size="sm" className="min-h-9 shrink-0" variant={stage === name ? "default" : "outline"} onClick={() => chooseStage(name)}>{name} · {count}</Button>
          ))}
        </div>
      )}

      {list.isLoading ? (
        <CardSkeleton rows={6} />
      ) : list.isError ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive" role="alert">Could not load photos. Check your connection and try again.</p>
      ) : photos.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <Images className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 font-medium">No photos here yet</p>
        </div>
      ) : (
        <DocumentGrid docs={photos} duplicates={duplicates} onOpen={(doc) => setOpen(photos.findIndex((p) => p.id === doc.id))} />
      )}

      {pageCount > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-2 text-sm">
          <Button variant="outline" className="min-h-11" onClick={() => { setPage((p) => Math.max(0, p - 1)); window.scrollTo({ top: 0 }); }} disabled={page === 0 || list.isFetching}>
            <ChevronLeft className="size-4" /> Newer
          </Button>
          <span className="text-muted-foreground" aria-live="polite">Page {page + 1} of {pageCount}</span>
          <Button variant="outline" className="min-h-11" onClick={() => { setPage((p) => Math.min(pageCount - 1, p + 1)); window.scrollTo({ top: 0 }); }} disabled={page >= pageCount - 1 || list.isFetching}>
            Older <ChevronRight className="size-4" />
          </Button>
        </nav>
      )}

      <PhotoLightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
    </div>
  );
}
