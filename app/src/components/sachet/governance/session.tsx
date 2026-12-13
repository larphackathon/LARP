"use client";

import Link from "next/link";
import { LogIn, UserRound } from "lucide-react";
import { useApi } from "@/lib/use-api";
import type { SessionResponse } from "@/lib/sachet-types";
import { cn } from "@/lib/cn";

/** Who is signed in, read from the server (the role shown here is never trusted by the server). */
export function useSession() {
  return useApi<SessionResponse>("/api/sachet/session", { fresh: true });
}

/** One line at the top of each governance page: the demo account in use, its role and scope. */
export function SessionBar({ session, className }: { session: ReturnType<typeof useSession>; className?: string }) {
  const a = session.data?.actor;
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface-2/60 px-3 py-2", className)}>
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-small text-ink-2">
        <UserRound className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
        {session.status === "loading" && !session.data ? (
          "Checking sign-in…"
        ) : session.status === "error" ? (
          <span>Sign-in status could not be checked: {session.error}</span>
        ) : a ? (
          <>
            <span>
              Signed in as <span className="font-medium text-ink">{a.displayName}</span>
            </span>
            <span className="font-mono text-micro text-ink-3">
              {a.roleLabel}
              {a.tierMax ? ` · approves up to ${a.tierMax}` : ""}
              {a.scopes.length ? ` · scope ${a.scopes.map((s) => s.name).join(", ")}` : ""}
            </span>
          </>
        ) : (
          <span>Not signed in: public view.</span>
        )}
      </p>
      <Link href="/login" className="inline-flex items-center gap-1.5 text-small font-medium text-accent underline-offset-2 hover:underline">
        <LogIn className="size-3.5" aria-hidden="true" />
        {a ? "Switch demo account" : "Demo sign-in"}
      </Link>
    </div>
  );
}
