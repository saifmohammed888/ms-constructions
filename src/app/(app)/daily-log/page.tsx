"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ImageIcon, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CardSkeleton } from "@/components/ui/spinner";
import { ClaudeHint } from "@/components/claude-hint";
import { DocumentImage } from "@/components/document-image";
import { PhotoLightbox, type LightboxPhoto } from "@/components/photo-lightbox";
import { addDays, formatDate, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";

type LogDoc = { id: string; name: string; mimeType: string | null; category: string; uploadedAt?: string; webViewLink?: string | null };

type DailyLog = {
  id: string;
  date: string;
  workCompleted: string;
  workInProgress: string | null;
  workPlanned: string | null;
  blockers: string | null;
  materialsReceived: string | null;
  notes: string | null;
  status: string;
  documents: LogDoc[];
};

const IMAGE_NAME = /\.(png|jpe?g|gif|webp|heic|heif|avif)$/i;
const isImage = (doc: LogDoc) => (doc.mimeType ?? "").startsWith("image/") || IMAGE_NAME.test(doc.name);

/** Automatic placeholders and older draft text are days nobody wrote up yet. */
function isPlaceholder(log: DailyLog) {
  return log.status === "auto_generated" || /^DRAFT\s*[—-]|Please add what happened on site/i.test(log.workCompleted.trim());
}

const WEEKS = 8;

export default function DailyLogPage() {
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [lightbox, setLightbox] = useState<{ photos: LightboxPhoto[]; index: number } | null>(null);

  const list = useQuery({
    queryKey: ["daily-logs"],
    queryFn: async () => {
      const res = await fetch("/api/daily-logs");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load work logs");
      return data as DailyLog[];
    },
  });

  const logs = useMemo(() => list.data ?? [], [list.data]);
  const byDate = useMemo(() => {
    const map = new Map<string, DailyLog>();
    // A real entry wins over a placeholder for the same day.
    for (const log of logs) {
      const existing = map.get(log.date);
      if (!existing || (isPlaceholder(existing) && !isPlaceholder(log))) map.set(log.date, log);
    }
    return map;
  }, [logs]);

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (day && log.date !== day) return false;
      if (!needle) return true;
      return [log.workCompleted, log.workInProgress, log.workPlanned, log.blockers, log.materialsReceived, log.notes].filter(Boolean).join(" ").toLowerCase().includes(needle);
    });
  }, [logs, search, day]);

  const stats = useMemo(() => {
    const real = [...byDate.values()].filter((log) => !isPlaceholder(log));
    const photos = logs.reduce((n, log) => n + log.documents.filter(isImage).length, 0);
    const blockers = real.filter((log) => log.blockers?.trim()).length;
    return { logged: real.length, photos, blockers };
  }, [byDate, logs]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Work Log</h1>
        <p className="text-sm text-muted-foreground">What happened on site, day by day, with the photos from that day.</p>
      </div>

      <ClaudeHint example="Add today's work log: column shuttering done, 6 workers, blocker: steel short by 2 bundles" />

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Days logged" value={String(stats.logged)} />
        <Stat label="Photos" value={String(stats.photos)} />
        <Stat label="Days with blockers" value={String(stats.blockers)} tone={stats.blockers ? "warn" : undefined} />
      </div>

      <LogCalendar byDate={byDate} selected={day} onSelect={(next) => setDay((current) => (current === next ? "" : next))} />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input className="min-h-11 rounded-xl bg-white pl-9" placeholder="Search work, blockers, materials" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search work logs" />
      </div>
      {day && (
        <button type="button" onClick={() => setDay("")} className="self-start rounded-full bg-secondary px-3 py-1 text-xs font-medium">
          Showing {formatDate(day)} · show all
        </button>
      )}

      {list.isLoading ? (
        <CardSkeleton rows={5} />
      ) : list.isError ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive" role="alert">Could not load the work log. Check your connection and try again.</p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <CalendarDays className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 font-medium">{logs.length ? "Nothing matches" : "No work logs yet"}</p>
        </div>
      ) : (
        <ol className="relative flex flex-col gap-3 border-l-2 border-stone-200 pl-4 md:pl-6">
          {rows.map((log) => (
            <LogEntry
              key={log.id}
              log={log}
              onPhoto={(index) => {
                const photos = log.documents.filter(isImage).map((doc) => ({ id: doc.id, name: doc.name, uploadedAt: doc.uploadedAt, webViewLink: doc.webViewLink, caption: formatDate(log.date) }));
                setLightbox({ photos, index });
              }}
            />
          ))}
        </ol>
      )}

      <PhotoLightbox photos={lightbox?.photos ?? []} index={lightbox?.index ?? null} onIndex={(index) => setLightbox((current) => (current ? { ...current, index } : current))} onClose={() => setLightbox(null)} />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <div className={cn("rounded-2xl border bg-white p-3 shadow-sm", tone === "warn" && "border-amber-200 bg-amber-50")}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight">{value}</p>
    </div>
  );
}

/** Last eight weeks as a grid of days: logged, placeholder only, or nothing. */
function LogCalendar({ byDate, selected, onSelect }: { byDate: Map<string, DailyLog>; selected: string; onSelect: (date: string) => void }) {
  const today = todayIso();
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const start = addDays(today, -(WEEKS * 7 - 1) - (6 - weekday));
  const days = Array.from({ length: WEEKS * 7 + (6 - weekday) }, (_, i) => addDays(start, i)).filter((d) => d <= today);
  const weeks: string[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));

  return (
    <section aria-label="Days logged" className="rounded-2xl border bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Last {WEEKS} weeks</span>
        <span className="flex items-center gap-3">
          <Legend className="bg-emerald-500" label="Logged" />
          <Legend className="bg-amber-300" label="Not written up" />
          <Legend className="bg-stone-200" label="No entry" />
        </span>
      </div>
      <div className="flex gap-1 overflow-x-auto pb-1">
        {weeks.map((week) => (
          <div key={week[0]} className="flex flex-col gap-1">
            {week.map((date) => {
              const log = byDate.get(date);
              const state = !log ? "none" : isPlaceholder(log) ? "placeholder" : "logged";
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onSelect(date)}
                  title={`${formatDate(date)}: ${state === "logged" ? "logged" : state === "placeholder" ? "not written up" : "no entry"}`}
                  aria-label={`${formatDate(date)}, ${state === "logged" ? "logged" : state === "placeholder" ? "not written up" : "no entry"}`}
                  aria-pressed={selected === date}
                  className={cn(
                    "size-5 rounded-[5px] transition-transform hover:scale-110 sm:size-6",
                    state === "logged" ? "bg-emerald-500" : state === "placeholder" ? "bg-amber-300" : "bg-stone-200",
                    date === today && "ring-2 ring-stone-900/40",
                    selected === date && "ring-2 ring-primary",
                  )}
                />
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return <span className="hidden items-center gap-1 sm:flex"><span className={cn("size-2.5 rounded-sm", className)} />{label}</span>;
}

function LogEntry({ log, onPhoto }: { log: DailyLog; onPhoto: (index: number) => void }) {
  const placeholder = isPlaceholder(log);
  const photos = log.documents.filter(isImage);
  const files = log.documents.filter((doc) => !isImage(doc));
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${log.date}T00:00:00Z`));

  return (
    <li className="relative">
      <span className={cn("absolute -left-[1.4rem] top-4 size-3 rounded-full border-2 border-white md:-left-[1.9rem]", placeholder ? "bg-amber-300" : log.blockers ? "bg-red-500" : "bg-emerald-500")} aria-hidden="true" />
      <article className={cn("rounded-2xl border bg-white p-4 shadow-sm", placeholder && "border-dashed bg-stone-50 shadow-none")}>
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{formatDate(log.date)} <span className="text-sm font-normal text-muted-foreground">{weekday}</span></h2>
          {placeholder ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Not written up</span>
          ) : photos.length > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><ImageIcon className="size-3.5" aria-hidden="true" />{photos.length}</span>
          ) : null}
        </header>

        {placeholder ? (
          <p className="mt-2 text-sm text-muted-foreground">No work update was written for this day.</p>
        ) : (
          <div className="mt-3 flex flex-col gap-3 text-sm">
            <Section label="Done" text={log.workCompleted} />
            <Section label="In progress" text={log.workInProgress} />
            <Section label="Next" text={log.workPlanned} />
            <Section label="Blockers" text={log.blockers} tone="red" />
            <Section label="Materials received" text={log.materialsReceived} />
            <Section label="Notes" text={log.notes} />
          </div>
        )}

        {photos.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {photos.slice(0, 8).map((doc, index) => (
              <button key={doc.id} type="button" onClick={() => onPhoto(index)} className="relative overflow-hidden rounded-lg" aria-label={`Open photo ${doc.name}`}>
                <DocumentImage id={doc.id} alt={doc.name} preview className="aspect-square w-full" imgClassName="size-full object-cover" />
                {index === 7 && photos.length > 8 && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-sm font-semibold text-white">+{photos.length - 8}</span>
                )}
              </button>
            ))}
          </div>
        )}
        {files.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {files.map((doc) => (
              <li key={doc.id}><a href={`/api/documents/${doc.id}/file`} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center rounded-full bg-secondary px-3 py-1 text-xs underline-offset-2 hover:underline"><span className="truncate">{doc.name}</span></a></li>
            ))}
          </ul>
        )}
      </article>
    </li>
  );
}

function Section({ label, text, tone }: { label: string; text: string | null; tone?: "red" }) {
  if (!text?.trim()) return null;
  return (
    <div className={cn(tone === "red" && "rounded-lg bg-red-50 p-2 text-red-950")}>
      <p className={cn("text-[11px] font-semibold uppercase tracking-wide", tone === "red" ? "text-red-700" : "text-muted-foreground")}>{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap leading-6">{text}</p>
    </div>
  );
}
