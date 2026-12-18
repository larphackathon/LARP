"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { SOURCES } from "@/core/sources";
import { cn } from "@/lib/cn";

interface Notice {
  id: string;
  title: string;
  body: string;
  href?: string;
  linkLabel?: string;
}

/**
 * Workspace notices derived from the real state of the app (connections, place selection,
 * pending framework updates). Nothing here is invented activity.
 */
function useNotices(): Notice[] {
  const { location } = useWorkspace();
  const notices: Notice[] = [];
  const needKeys = SOURCES.filter((s) => s.integration === "credentials_required");
  if (needKeys.length) {
    notices.push({
      id: "needs-credentials",
      title: `${needKeys.length} sources need credentials`,
      body: `${needKeys.map((s) => s.name).join(", ")} are labelled placeholders until keys are configured on the server. Air quality falls back to the CAMS model, labelled Modelled.`,
      href: "/methodology#sources",
      linkLabel: "See sources",
    });
  }
  if (!location) {
    notices.push({
      id: "no-place",
      title: "No place selected",
      body: "Choose a place so modules know where to look.",
      href: "/geographic",
      linkLabel: "Choose a place",
    });
  }
  notices.push({
    id: "next-security",
    title: "Next.js security release scheduled for 15 Dec 2026",
    body: "This build runs Next.js 16.5.1. Update to the patched release when it ships.",
  });
  return notices;
}

export function Notifications() {
  const notices = useNotices();
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<string[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const unread = notices.filter((n) => !read.includes(n.id)).length;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="notice-panel"
        aria-label={`Notices, ${unread} unread`}
        onClick={() => setOpen((o) => !o)}
        className="press relative inline-flex size-10 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink"
      >
        <Bell className="size-4" aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[0.625rem] leading-none text-on-accent"
          >
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div
          id="notice-panel"
          role="region"
          aria-label="Notices"
          className="fixed top-16 right-2 left-2 z-40 rounded-panel border glass-strong menu-enter shadow-overlay sm:absolute sm:top-full sm:right-0 sm:left-auto sm:mt-1.5 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <h2 className="text-h3 font-semibold">Notices</h2>
            <button
              type="button"
              disabled={unread === 0}
              onClick={() => setRead(notices.map((n) => n.id))}
              className="text-small text-accent hover:underline disabled:text-ink-3 disabled:no-underline"
            >
              Mark all as read
            </button>
          </div>
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
            {notices.map((n) => {
              const isUnread = !read.includes(n.id);
              return (
                <li key={n.id} className="flex gap-2.5 px-3.5 py-3">
                  <span
                    aria-hidden="true"
                    className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", isUnread ? "bg-accent" : "bg-transparent")}
                  />
                  <div className="min-w-0">
                    <p className="text-body font-medium text-ink">
                      {n.title}
                      {isUnread && <span className="sr-only"> (unread)</span>}
                    </p>
                    <p className="text-small text-ink-2">{n.body}</p>
                    {n.href && (
                      <Link
                        href={n.href}
                        onClick={() => {
                          setRead((r) => [...r, n.id]);
                          setOpen(false);
                        }}
                        className="mt-1 inline-block text-small font-medium text-accent hover:underline"
                      >
                        {n.linkLabel}
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
