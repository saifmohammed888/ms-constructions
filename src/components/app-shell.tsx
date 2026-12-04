"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarDays, CheckSquare, FileText, Home, Images, IndianRupee, ListChecks, MoreHorizontal, Settings, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/daily-log", label: "Work Log", icon: CalendarDays },
  { href: "/gallery", label: "Gallery", icon: Images },
  { href: "/expenses", label: "Expenses", icon: IndianRupee },
  { href: "/insights", label: "Insights", icon: BarChart3 },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/more", label: "Trackers", icon: ListChecks },
];

// Five tabs fit a phone; everything else is one tap away under More.
const MOBILE_NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/daily-log", label: "Log", icon: CalendarDays },
  { href: "/expenses", label: "Money", icon: IndianRupee },
  { href: "/gallery", label: "Gallery", icon: Images },
];
const MORE_PATHS = ["/more", "/settings", "/documents", "/insights", "/tasks", "/contacts"];

const ROUTE_QUERIES: Record<string, { key: string[]; url: string }> = {
  "/": { key: ["dashboard"], url: "/api/dashboard" },
  "/daily-log": { key: ["daily-logs"], url: "/api/daily-logs" },
  "/expenses": { key: ["expenses", ""], url: "/api/expenses" },
  "/insights": { key: ["expenses", ""], url: "/api/expenses" },
  "/contacts": { key: ["contacts"], url: "/api/contacts" },
  "/tasks": { key: ["tasks"], url: "/api/tasks" },
};

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export function AppShell({ children, projectName }: { children: React.ReactNode; projectName: string }) {
  const path = usePathname();
  const queryClient = useQueryClient();
  // Start loading a screen's data as soon as the finger touches its tab.
  const prefetch = useCallback((href: string) => {
    const query = ROUTE_QUERIES[href];
    if (!query) return;
    void queryClient.prefetchQuery({
      queryKey: query.key,
      queryFn: async () => {
        const response = await fetch(query.url);
        if (!response.ok) throw new Error(`Could not prefetch ${href}`);
        return response.json();
      },
      staleTime: 60_000,
    });
  }, [queryClient]);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r bg-white p-5 md:flex md:flex-col">
        <div className="mb-8 flex items-center gap-2 px-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-zinc-950 text-sm font-bold text-white">MS</span>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Site space</p>
            <p className="truncate font-semibold">{projectName}</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} onMouseEnter={() => prefetch(item.href)} onFocus={() => prefetch(item.href)} aria-current={isActive(path, item.href) ? "page" : undefined}
              className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors", isActive(path, item.href) ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-secondary")}>
              <item.icon className="size-4" />{item.label}
            </Link>
          ))}
        </nav>
        <Link href="/settings" className={cn("mt-auto flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm", path.startsWith("/settings") ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary")}>
          <Settings className="size-4" />Settings
        </Link>
      </aside>

      <div className="md:pl-64">
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between border-b border-black/5 bg-background/90 px-4 py-3 backdrop-blur md:hidden">
          <p className="truncate text-sm font-semibold">{projectName}</p>
          <Link href="/settings" aria-label="Settings" className="inline-flex size-11 items-center justify-center"><Settings className="size-5" /></Link>
        </header>
        <main className="px-4 pb-28 pt-5 md:px-8 md:pb-10">{children}</main>
      </div>

      <nav aria-label="Primary navigation" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-black/5 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {MOBILE_NAV.map((item) => (
          <Link key={item.href} href={item.href} onTouchStart={() => prefetch(item.href)} aria-current={isActive(path, item.href) ? "page" : undefined}
            className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-[11px]", isActive(path, item.href) ? "font-semibold text-foreground" : "text-muted-foreground")}>
            <item.icon className="size-5" />{item.label}
          </Link>
        ))}
        <Link href="/more" aria-current={MORE_PATHS.some((p) => path.startsWith(p)) ? "page" : undefined}
          className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-[11px]", MORE_PATHS.some((p) => path.startsWith(p)) ? "font-semibold text-foreground" : "text-muted-foreground")}>
          <MoreHorizontal className="size-5" />More
        </Link>
      </nav>
    </div>
  );
}
