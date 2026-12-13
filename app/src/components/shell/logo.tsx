import Link from "next/link";
import { site } from "@/config/site";

/** Mark: isolines around one observation point. No leaves, no globe. */
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" className="shrink-0 text-accent">
      <rect x="0.5" y="0.5" width="25" height="25" rx="5" fill="currentColor" />
      <g fill="none" stroke="var(--on-accent)" strokeWidth="1.4" strokeLinecap="round">
        <path d="M5 17.5c2.2-5.6 6.4-8.3 11.4-7.4 2.2.4 3.7 1.4 4.6 2.6" opacity="0.55" />
        <path d="M7.6 19.2c1.6-3.6 4.4-5.3 7.6-4.8 1.6.3 2.7 1 3.4 1.9" opacity="0.8" />
      </g>
      <circle cx="13" cy="19.5" r="1.9" fill="var(--on-accent)" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-control" aria-label={`${site.name}, go to dashboard`}>
      <LogoMark />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[0.9375rem] font-semibold tracking-[-0.01em] text-ink">{site.name}</span>
        <span className="block truncate font-mono text-micro text-ink-3">{site.workspace}</span>
      </span>
    </Link>
  );
}
