import type { Metadata } from "next";
import { MessageSquareText, Newspaper, Radio } from "lucide-react";
import Link from "next/link";
import { findNavItem } from "@/config/navigation";
import { getIndicator } from "@/core/indicators";
import { LIVE_SOURCES } from "@/core/sources";
import { MetricCard, MetricStrip } from "@/components/ui/metric-card";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { SourceAttribution } from "@/components/ui/source-attribution";
import { EmptyState } from "@/components/ui/states";
import { KindBadge } from "@/components/ui/kind-badge";
import { ContextBar } from "@/modules/context-bar";
import { EvidenceLedger } from "@/modules/evidence-ledger";
import { GeoSnapshot } from "@/modules/geo-snapshot";
import { SampleTrendPanel } from "@/modules/sample-trend-panel";
import { SourceHealthTable } from "@/modules/source-health-table";

const page = findNavItem("/");
export const metadata: Metadata = { title: page.label };

// Until a topic config chooses indicators (Phase 1 topic loader), show one per category.
const HEADLINE = ["temperature_2m", "precipitation_sum", "pm25", "wind_speed_10m"]
  .map((c) => getIndicator(c))
  .filter((i) => i !== undefined);

export default function DashboardPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <ContextBar />
      <EvidenceLedger counts={{ unavailable: HEADLINE.length }} sampleBlocks={1} />

      <section aria-labelledby="indicators-title" className="mb-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="indicators-title" className="text-h2 font-semibold">
            Climate indicators
          </h2>
          <p className="text-small text-ink-3">
            Values appear when the {LIVE_SOURCES.map((s) => s.name).join(", ")} adapters are connected.
          </p>
        </div>
        <MetricStrip>
          {HEADLINE.map((ind) => (
            <MetricCard key={ind.code} indicator={ind} record={null} unavailableReason="Source not connected yet." />
          ))}
        </MetricStrip>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <SampleTrendPanel />
        <div className="xl:col-span-4">
          <GeoSnapshot />
        </div>

        <Panel
          id="monitoring"
          title="No data source is reporting yet"
          description="Environmental monitoring and source transparency: what each source supplies, its data kind and its status."
          className="xl:col-span-7"
          actions={
            <Link href="/methodology#sources" className="text-small font-medium text-accent hover:underline">
              All source details
            </Link>
          }
        >
          <SourceHealthTable limit={5} />
        </Panel>

        <Panel id="observations" title="Recent observations" description="Latest observed values near the selected place." className="xl:col-span-5" footer={<SourceAttribution sources={["openaq", "nasa-firms"]} />}>
          <EmptyState title="No observations to show" icon={Radio}>
            Observations come from station networks (OpenAQ) and satellites (NASA FIRMS). They will be listed here,
            newest first, each with its station or detection time.
          </EmptyState>
        </Panel>

        <Panel id="developments" title="Climate developments" description="Notable events and reports relevant to the topic." className="xl:col-span-6">
          <EmptyState title="No news source chosen" icon={Newspaper}>
            This slot needs a decision: which publisher or feed counts as a credible source of climate developments.
            Until one is approved, nothing is shown here.
          </EmptyState>
        </Panel>

        <Panel
          id="ai-insights"
          title="AI interpretation"
          description="Plain-language reading of the data above, with the records it used."
          className="xl:col-span-6"
          actions={<KindBadge kind="ai_interpretation" />}
        >
          <EmptyState
            title="Nothing to interpret yet"
            icon={MessageSquareText}
            action={
              <Link href="/assistant" className="text-small font-medium text-accent hover:underline">
                How the assistant will answer
              </Link>
            }
          >
            The assistant only writes from data records the app has fetched, and cites them. With no records, it stays
            silent rather than guessing.
          </EmptyState>
        </Panel>
      </div>
    </PageContainer>
  );
}
