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
    <section aria-labelledby="welcome-title" className="relative mb-8 overflow-hidden rounded-panel border border-line bg-accent-soft/60 p-5 shadow-card sm:p-8">
      <div className="hero-contours pointer-events-none absolute inset-0" aria-hidden="true" />
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss the introduction"
        className="press absolute top-3 right-3 z-10 grid size-10 place-items-center rounded-control text-ink-2 hover:bg-surface hover:text-ink"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <h2 id="welcome-title" className="relative max-w-2xl pr-10 text-h1 font-semibold tracking-[-0.025em] text-ink">
        New to Sachet? Here is what it does.
      </h2>
      <p className="relative mt-3 max-w-[68ch] text-body text-ink-2">
        Sachet helps you see what is recorded, forecast or reported about natural hazards near a place in Nepal, with every source, time and gap shown. It is a prototype: its levels are estimates and never official warnings, alerts are demonstrations that are never sent, and the incident records are fictional and marked DEMO.
      </p>
      <ul className="relative mt-6 grid gap-3 sm:grid-cols-3">
        <li>
          <Link href="/map" className="flex h-full items-start gap-2.5 glass rounded-control border p-4 shadow-card transition-[border-color,box-shadow] hover:border-accent hover:shadow-raised">
            <MapPinned className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <span className="block text-body font-medium text-ink">Check a place</span>
              <span className="block text-small text-ink-2">Open the hazard map and see why each level is what it is.</span>
            </span>
          </Link>
        </li>
        <li>
          <Link href="/field" className="flex h-full items-start gap-2.5 glass rounded-control border p-4 shadow-card transition-[border-color,box-shadow] hover:border-accent hover:shadow-raised">
            <Sprout className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <span className="block text-body font-medium text-ink">Field safety</span>
              <span className="block text-small text-ink-2">Rain, rivers, landslides and air for an area, in plain words.</span>
            </span>
          </Link>
        </li>
        <li>
          <button type="button" onClick={openSaathi} className="flex h-full w-full items-start gap-2.5 glass rounded-control border p-4 text-left shadow-card transition-[border-color,box-shadow] hover:border-accent hover:shadow-raised">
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
