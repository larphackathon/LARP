import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { findNavItem } from "@/config/navigation";
import { DATA_KINDS, KIND_ORDER } from "@/core/data-kinds";
import { SOURCES } from "@/core/sources";
import { KindBadge } from "@/components/ui/kind-badge";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";

const page = findNavItem("/methodology");
export const metadata: Metadata = { title: page.label };

const PRINCIPLES = [
  ["No invented data", "Missing data is shown as unavailable. Sample data is always labelled “Sample data”."],
  ["Every value has a record", "Source, licence, location, valid time, retrieval time, unit, update frequency and limitations travel with each value."],
  ["Kinds are labelled honestly", "Open-Meteo “current” values and ERA5 are modelled, not observed. OpenAQ station readings are observed."],
  ["Stale data says so", "A value older than its source's update frequency is marked stale and never called live."],
  ["Accuracy per task", "No platform-wide accuracy figure. Each predictive task publishes its own evaluation against a named dataset."],
  ["Keys stay on the server", "The browser never calls a data or AI provider. Every request goes through this app's server routes."],
];

export default function MethodologyPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel id="principles" title="How values are handled" className="xl:col-span-5">
          <dl className="space-y-3">
            {PRINCIPLES.map(([t, d]) => (
              <div key={t}>
                <dt className="text-body font-medium text-ink">{t}</dt>
                <dd className="text-small text-ink-2">{d}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel id="kinds" title="Six labels, one on every value" description="Shape carries the meaning, so the labels work without colour." className="xl:col-span-7">
          <ul className="-mx-4 divide-y divide-line border-y border-line">
            {KIND_ORDER.map((k) => (
              <li key={k} className="grid grid-cols-1 gap-1.5 px-4 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
                <span>
                  <KindBadge kind={k} />
                </span>
                <span className="text-small text-ink-2">
                  {DATA_KINDS[k].meaning}
                  <span className="block text-micro text-ink-3">Example: {DATA_KINDS[k].example}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <section id="sources" aria-labelledby="sources-title" className="scroll-mt-20 xl:col-span-12">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="sources-title" className="text-h2 font-semibold">
              Data sources
            </h2>
            <p className="text-small text-ink-3">Access terms checked on providers&rsquo; own pages, 12 and 13 Dec 2026. None is connected in this build.</p>
          </div>
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-panel border border-line bg-line md:grid-cols-2 xl:grid-cols-3">
            {SOURCES.map((s) => (
              <article key={s.id} id={`source-${s.id}`} className="scroll-mt-20 bg-surface p-4 target:bg-accent-soft md:last:odd:col-span-2 xl:last:odd:col-span-1 xl:last:[&:nth-child(3n+1)]:col-span-3">
                <header className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-h3 font-semibold text-ink">{s.name}</h3>
                    <p className="text-small text-ink-3">{s.provider}</p>
                  </div>
                  <span className="font-mono text-micro whitespace-nowrap text-ink-2">
                    Phase {s.plannedPhase}
                    {s.mode === "batch" ? " · batch" : ""}
                  </span>
                </header>
                <p className="mb-2 text-small text-ink-2">{s.gives}</p>
                <div className="mb-3 flex flex-wrap gap-1">
                  {s.kinds.map((k) => (
                    <KindBadge key={k} kind={k} compact />
                  ))}
                </div>
                <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-small">
                  <dt className="text-ink-3">Access</dt>
                  <dd className="text-ink-2">{s.auth}</dd>
                  <dt className="text-ink-3">Limits</dt>
                  <dd className="text-ink-2">{s.limits}</dd>
                  <dt className="text-ink-3">Licence</dt>
                  <dd className="text-ink-2">{s.licence}</dd>
                  <dt className="text-ink-3">Coverage</dt>
                  <dd className="text-ink-2">{s.coverage}</dd>
                  <dt className="text-ink-3">Status</dt>
                  <dd className="font-mono text-micro leading-5 text-ink-2">{s.connection === "connected" ? "Connected" : "Not connected"}</dd>
                </dl>
                <a
                  href={s.termsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1 text-small font-medium text-accent hover:underline"
                >
                  Provider terms
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </article>
            ))}
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
