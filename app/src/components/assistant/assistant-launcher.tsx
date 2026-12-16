"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { SaathiRobot } from "./saathi-robot";

/**
 * Saathi's floating button. The panel's code (chat, voice, captions) loads on the first open, and
 * starts loading early when the pointer or focus reaches the button. The Gemini Live SDK loads later
 * still, only when someone presses "Start talking".
 *
 * Any page can open the panel with `openSaathi()`, which is how the assistant page offers voice.
 */

const loadPanel = () => import("./assistant-panel");
const AssistantPanel = dynamic(loadPanel, { ssr: false });

export const OPEN_EVENT = "sachet:open-saathi";

export function openSaathi() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Pages with their own full assistant or no shell use keep only the panel, not the floating button. */
const NO_BUTTON = ["/assistant", "/login"];
/** Map pages: lift the button above the map's attribution and scale controls. */
const MAP_PAGES = ["/map", "/geographic"];

export function AssistantLauncher() {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onOpen = () => {
      setLoaded(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  // Give focus back to the button when the panel closes.
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const hidden = NO_BUTTON.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const onMap = MAP_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  return (
    <>
      {!hidden && (
        <button
          ref={button}
          type="button"
          onClick={() => {
            setLoaded(true);
            setOpen((o) => !o);
          }}
          onPointerEnter={() => void loadPanel()}
          onFocus={() => void loadPanel()}
          aria-expanded={open}
          aria-controls={loaded ? "saathi-panel" : undefined}
          aria-label={open ? "Close Saathi, Sachet's assistant" : "Open Saathi, Sachet's assistant"}
          title="Saathi, Sachet's assistant"
          className={cn(
            "fixed right-4 z-40 grid size-14 place-items-center rounded-full border border-line-strong bg-surface shadow-lg transition-transform hover:scale-105 motion-reduce:transition-none motion-reduce:hover:scale-100",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            onMap ? "bottom-16" : "bottom-4",
            open && "max-sm:hidden",
          )}
        >
          <SaathiRobot variant="head" className="size-11" />
        </button>
      )}
      {loaded && <AssistantPanel open={open} onClose={close} />}
    </>
  );
}
