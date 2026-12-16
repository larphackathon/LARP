"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MapPinned, MessageCircleQuestion, Sprout, X } from "lucide-react";
import { openSaathi } from "@/components/assistant/assistant-launcher";

const KEY = "sachet.welcome.v1";

/**
 * First-visit introduction on the dashboard: what Sachet is in plain words, what it is not, and
 * three places to start. Dismissing it is remembered in this browser. It says nothing about live
 * data, so it can never be out of date.
 */
export function Welcome() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    // Saved choices are only known in the browser, so they are applied after the first render.
    const t = window.setTimeout(() => {
      try {
        setShow(localStorage.getItem(KEY) !== "dismissed");
      } catch {
        setShow(true);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  if (!show) return null;

  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, "dismissed");
    } catch {
      /* storage unavailable: the intro returns next visit */
    }
  };

  return (
    <section aria-labelledby="welcome-title" className="relative mb-5 rounded-panel border border-line border-l-4 border-l-accent bg-accent-soft p-4 sm:p-5">
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss the introduction"
        className="absolute top-2 right-2 grid size-8 place-items-center rounded-control text-ink-2 hover:bg-surface hover:text-ink"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <h2 id="welcome-title" className="pr-8 text-h2 font-semibold text-ink">
        New to Sachet? Here is what it does.
      </h2>
      <p className="mt-1.5 max-w-3xl text-body text-ink-2">
        Sachet helps you see what is recorded, forecast or reported about natural hazards near a place in Nepal, with every source, time and gap shown. It is a prototype: its levels are estimates and never official warnings, alerts are demonstrations that are never sent, and the incident records are fictional and marked DEMO.
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-3">
        <li>
          <Link href="/map" className="flex h-full items-start gap-2.5 rounded-control border border-line-strong bg-surface p-3 hover:border-accent">
            <MapPinned className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <span className="block text-body font-medium text-ink">Check a place</span>
              <span className="block text-small text-ink-2">Open the hazard map and see why each level is what it is.</span>
            </span>
          </Link>
        </li>
        <li>
          <Link href="/field" className="flex h-full items-start gap-2.5 rounded-control border border-line-strong bg-surface p-3 hover:border-accent">
            <Sprout className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <span className="block text-body font-medium text-ink">Field safety</span>
              <span className="block text-small text-ink-2">Rain, rivers, landslides and air for an area, in plain words.</span>
            </span>
          </Link>
        </li>
        <li>
          <button type="button" onClick={openSaathi} className="flex h-full w-full items-start gap-2.5 rounded-control border border-line-strong bg-surface p-3 text-left hover:border-accent">
            <MessageCircleQuestion className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <span className="block text-body font-medium text-ink">Ask Saathi</span>
              <span className="block text-small text-ink-2">Our assistant explains any page and answers from Sachet&apos;s data.</span>
            </span>
          </button>
        </li>
      </ul>
    </section>
  );
}
