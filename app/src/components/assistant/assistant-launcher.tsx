"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { readPrefs, writePrefs } from "./saathi-prefs";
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
  const [hiddenByUser, setHiddenByUser] = useState(false);
  const [bubble, setBubble] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onOpen = () => {
      writePrefs({ hidden: false });
      setHiddenByUser(false);
      setLoaded(true);
      setOpen(true);
      setBubble(false);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  // Give focus back to the button when the panel closes.
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  // First visit only: a short welcome next to the button. It is marked as shown the moment it appears,
  // so a returning visitor never sees it again, and it waits until the page has settled.
  useEffect(() => {
    const prefs = readPrefs();
    // Saved choices are only known in the browser, so they are applied after the first render.
    const restore = window.setTimeout(() => setHiddenByUser(prefs.hidden), 0);
    if (prefs.greeted || prefs.hidden) return () => window.clearTimeout(restore);
    const t = window.setTimeout(() => {
      if (NO_BUTTON.some((p) => window.location.pathname === p || window.location.pathname.startsWith(`${p}/`))) return;
      writePrefs({ greeted: true });
      setBubble(true);
    }, 1400);
    return () => {
      window.clearTimeout(restore);
      window.clearTimeout(t);
    };
  }, []);

  const hidden = NO_BUTTON.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const onMap = MAP_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const hide = () => {
    writePrefs({ hidden: true, greeted: true });
    setHiddenByUser(true);
    setOpen(false);
    setBubble(false);
  };

  return (
    <>
      {!hidden && !hiddenByUser && bubble && !open && (
        <div
          role="status"
          className={cn(
            "fixed right-4 z-40 w-[min(19rem,calc(100vw-2rem))] rounded-panel border border-line-strong bg-surface p-3.5 text-ink shadow-lg",
            onMap ? "bottom-32" : "bottom-20",
          )}
        >
          <button type="button" onClick={() => setBubble(false)} aria-label="Dismiss welcome" className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink">
            <X className="size-4" aria-hidden="true" />
          </button>
          <p className="pr-6 text-body font-semibold">Hey there! Welcome to Sachet.</p>
          <p className="mt-1 text-small text-ink-2">
            I&apos;m Saathi, your little assistant. I can show you around, explain what you are looking at on each page, and answer questions from Sachet&apos;s data. Tap me whenever you are stuck.
          </p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setBubble(false);
                setLoaded(true);
                setOpen(true);
              }}
              className="rounded-control bg-accent px-3 py-1.5 text-small font-medium text-on-accent hover:opacity-90"
            >
              Show me around
            </button>
            <button type="button" onClick={() => setBubble(false)} className="rounded-control px-3 py-1.5 text-small text-ink-2 hover:bg-surface-2">
              Not now
            </button>
          </div>
        </div>
      )}
      {!hidden && hiddenByUser && (
        <button
          type="button"
          onClick={() => {
            writePrefs({ hidden: false });
            setHiddenByUser(false);
          }}
          className={cn(
            "fixed right-0 z-40 flex items-center gap-1.5 rounded-l-control border border-r-0 border-line-strong bg-surface py-1.5 pr-2 pl-2.5 text-small font-medium text-ink-2 shadow-md hover:text-ink",
            onMap ? "bottom-16" : "bottom-4",
          )}
        >
          <SaathiRobot variant="head" className="size-5" />
          Show Saathi
        </button>
      )}
      {!hidden && !hiddenByUser && (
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
      {loaded && <AssistantPanel open={open && !hiddenByUser} onClose={close} onHide={hide} />}
    </>
  );
}
