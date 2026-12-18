"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import { AssistantLauncher } from "@/components/assistant/assistant-launcher";
import { Dialog } from "@/components/ui/dialog";
import { ToastProvider } from "@/components/ui/toast";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { EvidenceStatus } from "./evidence-status";
import { GlobalSearch } from "./global-search";
import { Logo } from "./logo";
import { NavList } from "./nav-list";
import { Notifications } from "./notifications";
import { ThemeToggle } from "./theme-toggle";

/**
 * Application shell: fixed sidebar from 1024 px, a drawer below that, and a sticky header
 * with search, evidence status, notices and theme. Pages render into <main>.
 */
const RAIL_KEY = "sachet.rail.v1";

export function AppShell({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const [compact, setCompact] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    // The saved rail width is only known in the browser, so it is applied after the first render.
    const t = window.setTimeout(() => {
      try {
        setCompact(localStorage.getItem(RAIL_KEY) === "compact");
      } catch {
        /* storage unavailable: full rail */
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  const toggleRail = () => {
    setCompact((c) => {
      try {
        localStorage.setItem(RAIL_KEY, c ? "full" : "compact");
      } catch {
        /* storage unavailable: applies for this visit */
      }
      return !c;
    });
    // MapLibre and charts measure their container; tell them the width changed.
    window.setTimeout(() => window.dispatchEvent(new Event("resize")), 220);
  };
  return (
    <WorkspaceProvider>
      <ToastProvider>
        <a
          href="#main"
          className="sr-only z-50 rounded-control bg-accent px-3 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        <div className={cn("min-h-dvh lg:grid lg:transition-[grid-template-columns] lg:duration-200", compact ? "lg:grid-cols-[4.5rem_minmax(0,1fr)]" : "lg:grid-cols-[16rem_minmax(0,1fr)]")}>
          <aside className="sticky top-0 hidden h-dvh flex-col overflow-hidden bg-rail text-rail-ink shadow-[inset_-1px_0_0_var(--rail-line)] lg:flex">
            <div className={cn("flex h-16 items-center", compact ? "justify-center px-0" : "px-6")}>
              {compact ? <Logo height={34} symbol /> : <Logo height={34} onDark />}
            </div>
            <div className="relative min-h-0 flex-1">
              <div className="rail-contours pointer-events-none absolute inset-x-0 bottom-0 h-56" aria-hidden="true" />
              <div className={cn("relative h-full overflow-y-auto pt-4 pb-8 [scrollbar-color:var(--rail-line)_transparent]", compact ? "px-3" : "px-4")}>
                <NavList tone="rail" compact={compact} />
              </div>
            </div>
            <div className={cn("flex items-center gap-2 border-t border-rail-line py-3", compact ? "justify-center px-0" : "pr-3 pl-6")}>
              {!compact && <p className="min-w-0 flex-1 font-mono text-micro text-rail-ink-3">Build: data engine · keyless sources only</p>}
              <button
                type="button"
                onClick={toggleRail}
                aria-label={compact ? "Show menu labels" : "Collapse menu to icons"}
                aria-pressed={compact}
                title={compact ? "Show menu labels" : "Collapse menu to icons"}
                className="press grid size-10 shrink-0 place-items-center rounded-control text-rail-ink-2 hover:bg-rail-hover hover:text-rail-ink"
              >
                {compact ? <PanelLeftOpen className="size-[18px]" aria-hidden="true" /> : <PanelLeftClose className="size-[18px]" aria-hidden="true" />}
              </button>
            </div>
          </aside>

          <div className="flex min-w-0 flex-col">
            <header className="glass sticky top-0 z-30 flex h-16 items-center gap-2 border-b px-4 shadow-none! sm:px-6 lg:px-10">
              <button
                type="button"
                onClick={() => setDrawer(true)}
                aria-label="Open navigation"
                className="inline-flex size-10 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink lg:hidden"
              >
                <Menu className="size-5" aria-hidden="true" />
              </button>
              <div className="min-w-0 lg:hidden">
                <Logo height={28} />
              </div>
              <div className="ml-auto flex items-center gap-1 sm:gap-2 lg:ml-0 lg:flex-1">
                <GlobalSearch />
                <div className="flex items-center gap-1 lg:ml-auto">
                  <EvidenceStatus className="max-sm:hidden" />
                  <Notifications />
                  <ThemeToggle />
                </div>
              </div>
            </header>
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
              <div key={pathname} className="page-enter">
                {children}
              </div>
            </main>
          </div>
        </div>

        <Dialog open={drawer} onClose={() => setDrawer(false)} title="Navigation" placement="left" className="lg:hidden">
          <div className="-mx-1">
            <div className="mb-4 ml-1 flex items-center justify-between gap-2 sm:hidden">
              <EvidenceStatus />
            </div>
            <NavList onNavigate={() => setDrawer(false)} />
          </div>
        </Dialog>
        <AssistantLauncher />
      </ToastProvider>
    </WorkspaceProvider>
  );
}
