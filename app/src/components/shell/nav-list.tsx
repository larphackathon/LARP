"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS, isActive } from "@/config/navigation";
import { cn } from "@/lib/cn";

/** Grouped navigation, shared by the desktop sidebar and the mobile drawer. */
export function NavList({ onNavigate, tone = "surface", compact = false }: { onNavigate?: () => void; tone?: "rail" | "surface"; compact?: boolean }) {
  const rail = tone === "rail";
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className={cn("flex flex-col", compact ? "gap-4" : "gap-6")}>
      {NAV_GROUPS.map((group) => (
        <div key={group.id}>
          <h2 id={`nav-${group.id}`} className={cn(compact ? "sr-only" : "mb-2 px-3 text-micro font-medium tracking-[0.02em]", rail ? "text-rail-ink-3" : "text-ink-3")}>
            {group.label}
          </h2>
          <ul aria-labelledby={`nav-${group.id}`} className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    title={compact ? item.label : undefined}
                    className={cn(
                      "press relative flex min-h-10 items-center gap-3 rounded-control py-2 text-[0.9375rem] leading-5 transition-colors duration-150",
                      compact ? "justify-center px-0" : "px-3",
                      "before:absolute before:top-2.5 before:bottom-2.5 before:left-0 before:w-[3px] before:rounded-full before:transition-colors",
                      rail
                        ? active
                          ? "bg-rail-active font-medium text-rail-ink before:bg-rail-accent"
                          : "text-rail-ink-2 before:bg-transparent hover:bg-rail-hover hover:text-rail-ink"
                        : active
                          ? "bg-accent-soft font-medium text-accent-strong before:bg-accent"
                          : "text-ink-2 before:bg-transparent hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <Icon className={cn("size-[18px] shrink-0", rail && active && "text-rail-accent")} aria-hidden="true" strokeWidth={active ? 2 : 1.6} />
                    <span className={compact ? "sr-only" : "min-w-0"}>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
