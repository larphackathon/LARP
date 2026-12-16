import type { RobotMood } from "@/ai/voice/machine";
import { cn } from "@/lib/cn";

/**
 * Saathi, the robot from the Sachet pitch deck (v3 clip, /mnt/project-files/pitch/robot-clip/
 * saathi-clip.html), drawn from the same vector shapes and brand colours: nothing redrawn. Moods
 * animate parts of the original with CSS only (globals.css, `.saathi`), and every animation stops
 * for people who prefer reduced motion.
 *
 * `variant="head"` crops the viewBox to the head for small icons.
 */
export function SaathiRobot({ mood = "idle", variant = "full", className, title }: { mood?: RobotMood; variant?: "full" | "head"; className?: string; title?: string }) {
  const viewBox = variant === "head" ? "52 6 216 210" : "0 0 320 400";
  return (
    <svg viewBox={viewBox} className={cn("saathi", `saathi--${mood}`, className)} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title} focusable="false">
      {variant === "full" && <ellipse cx="160" cy="392" rx="110" ry="8" fill="currentColor" opacity=".12" />}
      <g className="saathi-body">
        <line x1="160" y1="58" x2="160" y2="22" stroke="#A9B9C0" strokeWidth="6" strokeLinecap="round" />
        <circle className="saathi-light" cx="160" cy="18" r="10" fill="#E3B05E" />
        <rect x="62" y="56" width="196" height="150" rx="58" fill="#DCE4E6" stroke="#A9B9C0" strokeWidth="5" />
        <rect x="84" y="82" width="152" height="96" rx="40" fill="#12222B" />
        <ellipse className="saathi-eye" cx="128" cy="122" rx="14" ry="17" fill="#7CBCD4" />
        <ellipse className="saathi-eye" cx="192" cy="122" rx="14" ry="17" fill="#7CBCD4" />
        <rect className="saathi-mouth" x="140" y="150" width="40" height="10" rx="5" fill="#7CBCD4" />
        <circle cx="70" cy="132" r="12" fill="#A9B9C0" />
        <circle cx="250" cy="132" r="12" fill="#A9B9C0" />
        {variant === "full" && (
          <>
            <rect x="146" y="204" width="28" height="16" fill="#A9B9C0" />
            <rect x="86" y="218" width="148" height="132" rx="34" fill="#DCE4E6" stroke="#A9B9C0" strokeWidth="5" />
            <rect x="108" y="240" width="104" height="62" rx="12" fill="#12222B" />
            <text x="160" y="281" textAnchor="middle" style={{ fontFamily: "var(--font-devanagari), 'Noto Sans Devanagari', sans-serif" }} fontSize="22" fontWeight="600" fill="#7CBCD4">
              सचेत
            </text>
            <circle className="saathi-dot" cx="132" cy="324" r="7" fill="#E3B05E" />
            <circle className="saathi-dot" cx="160" cy="324" r="7" fill="#7CBCD4" />
            <circle className="saathi-dot" cx="188" cy="324" r="7" fill="#2B7A68" />
            <rect x="44" y="236" width="34" height="92" rx="17" fill="#DCE4E6" stroke="#A9B9C0" strokeWidth="5" />
            <g className="saathi-arm">
              <rect x="242" y="236" width="34" height="92" rx="17" fill="#DCE4E6" stroke="#A9B9C0" strokeWidth="5" />
            </g>
            <rect x="112" y="350" width="34" height="34" rx="10" fill="#A9B9C0" />
            <rect x="174" y="350" width="34" height="34" rx="10" fill="#A9B9C0" />
          </>
        )}
      </g>
    </svg>
  );
}
