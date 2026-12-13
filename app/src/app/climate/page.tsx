import type { Metadata } from "next";
import { MessageSquareText, Newspaper, Radio } from "lucide-react";
import Link from "next/link";
import { findNavItem } from "@/config/navigation";
import { SOURCES } from "@/core/sources";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { SourceAttribution } from "@/components/ui/source-attribution";
import { EmptyState } from "@/components/ui/states";
import { KindBadge } from "@/components/ui/kind-badge";
import { ContextBar } from "@/modules/context-bar";
import { EvidenceLedger, LedgerProvider } from "@/modules/evidence-ledger";
import { SourceHealthTable } from "@/modules/source-health-table";
import { FilterBar } from "@/components/workspace/filter-bar";
import { CommandCenter } from "./command-center";

const page = findNavItem("/climate");
export const metadata: Metadata = { title: page.label };

const OBSERVATION_SOURCES = SOURCES.filter((s) => s.id === "openaq" || s.id === "nasa-firms");

export default function ClimateCommandCenterPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <LedgerProvider>
        <ContextBar />
        <EvidenceLedger />

        <FilterBar show={["countries", "families", "providers", "availability"]} note="countries apply to climate-change and energy sections" />
        <CommandCenter />

        <h2 className="mt-8 mb-3 text-h2 font-semibold">Evidence and sources</h2>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <Panel
            id="monitoring"
            title="Where the numbers come from"
            description="Environmental monitoring and source transparency: each source's data kind, integration and last successful retrieval on this server."
            className="xl:col-span-7"
            actions={
              <Link href="/methodology#sources" className="text-small font-medium text-accent hover:underline">
                All source details
              </Link>
            }
          >
            <SourceHealthTable limit={9} />
          </Panel>

          <Panel id="observations" title="Recent observations" description="Latest station and satellite observations near the selected place." className="xl:col-span-5" footer={<SourceAttribution sources={["openaq", "nasa-firms"]} />}>
            <EmptyState title="No observation network is connected" icon={Radio}>
              {OBSERVATION_SOURCES.map((s) => s.name).join(" and ")} are not connected in this build: they need API keys, and their adapters are
              labelled placeholders that make no request. Air-quality cards above use the CAMS model instead and are labelled Modelled.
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
      </LedgerProvider>
    </PageContainer>
  );
}
