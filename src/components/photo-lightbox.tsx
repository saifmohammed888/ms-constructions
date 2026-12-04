"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Download, ExternalLink, X } from "lucide-react";
import { documentFileUrl } from "@/components/document-image";
import { formatDate } from "@/lib/format";

export type LightboxPhoto = { id: string; name: string; uploadedAt?: string; webViewLink?: string | null; caption?: string };

/**
 * Full-screen photo viewer: swipe or use the arrow keys to move, Escape to close.
 * Shows the full-size file, which the browser caches after the first view.
 */
export function PhotoLightbox({ photos, index, onIndex, onClose }: { photos: LightboxPhoto[]; index: number | null; onIndex: (index: number) => void; onClose: () => void }) {
  const touchX = useRef<number | null>(null);
  const open = index !== null && index >= 0 && index < photos.length;
  const photo = open ? photos[index] : null;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && index! < photos.length - 1) onIndex(index! + 1);
      if (e.key === "ArrowLeft" && index! > 0) onIndex(index! - 1);
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, index, photos.length, onIndex, onClose]);

  if (!photo) return null;
  const step = (delta: number) => {
    const next = index! + delta;
    if (next >= 0 && next < photos.length) onIndex(next);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={photo.name}
      className="fixed inset-0 z-[60] flex flex-col bg-black/95 text-white"
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
        touchX.current = null;
      }}
    >
      <div className="flex items-center justify-between gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{photo.name}</p>
          <p className="text-xs text-white/60">{index! + 1} of {photos.length}{photo.uploadedAt ? ` · ${formatDate(photo.uploadedAt.slice(0, 10))}` : ""}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <a href={documentFileUrl(photo.id, { download: true })} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10" aria-label="Download photo"><Download className="size-5" /></a>
          {photo.webViewLink && <a href={photo.webViewLink} target="_blank" rel="noreferrer" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10" aria-label="Open in Google Drive"><ExternalLink className="size-5" /></a>}
          <button type="button" onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10" aria-label="Close"><X className="size-6" /></button>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={photo.id} src={documentFileUrl(photo.id)} alt={photo.name} className="max-h-full max-w-full object-contain" />
        <button type="button" onClick={() => step(-1)} disabled={index === 0} className="absolute left-2 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 md:inline-flex" aria-label="Previous photo"><ChevronLeft className="size-6" /></button>
        <button type="button" onClick={() => step(1)} disabled={index === photos.length - 1} className="absolute right-2 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 md:inline-flex" aria-label="Next photo"><ChevronRight className="size-6" /></button>
      </div>
      {photo.caption && <p className="px-4 pt-2 text-center text-sm text-white/80">{photo.caption}</p>}
      <p className="px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] text-center text-xs text-white/50 md:hidden">Swipe to move between photos</p>
    </div>
  );
}
