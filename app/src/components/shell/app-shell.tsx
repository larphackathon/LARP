"use client";

import { useState, type ReactNode } from "react";
import { Menu } from "lucide-react";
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
export function AppShell({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  return (
    <WorkspaceProvider>
      <ToastProvider>
        <a
          href="#main"
          className="sr-only z-50 rounded-control bg-accent px-3 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
          <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface lg:flex">
            <div className="flex h-14 items-center border-b border-line px-4">
              <Logo />
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              <NavList />
            </div>
            <p className="border-t border-line px-4 py-3 font-mono text-micro text-ink-3">
              Build: data engine · keyless sources only
            </p>
          </aside>

          <div className="flex min-w-0 flex-col">
            <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur-sm sm:px-4 lg:px-6">
              <button
                type="button"
                onClick={() => setDrawer(true)}
                aria-label="Open navigation"
                className="inline-flex size-9 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 lg:hidden"
              >
                <Menu className="size-5" aria-hidden="true" />
              </button>
              <div className="min-w-0 lg:hidden">
                <Logo />
              </div>
              <div className="ml-auto flex items-center gap-1 sm:gap-2 lg:ml-0 lg:flex-1">
                <GlobalSearch />
                <div className="flex items-center gap-1 lg:ml-auto">
                  <EvidenceStatus className="max-sm:hidden" />
                  <Notifications />
                  <span className="max-sm:hidden">
                    <ThemeToggle />
                  </span>
                </div>
              </div>
            </header>
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
              {children}
            </main>
          </div>
        </div>

        <Dialog open={drawer} onClose={() => setDrawer(false)} title="Navigation" placement="left" className="lg:hidden">
          <div className="-mx-1">
            <div className="mb-4 ml-1 flex items-center justify-between gap-2 sm:hidden">
              <EvidenceStatus />
              <ThemeToggle />
            </div>
            <NavList onNavigate={() => setDrawer(false)} />
          </div>
        </Dialog>
        <AssistantLauncher />
      </ToastProvider>
    </WorkspaceProvider>
  );
}
