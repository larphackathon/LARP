import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { FilterBar } from "@/components/workspace/filter-bar";
import { ContextBar } from "@/modules/context-bar";
import { RULES } from "@/services/insights";
import { InsightsFeed } from "./insights-feed";

const page = findNavItem("/insights");
export const metadata: Metadata = { title: page.label };

export default function InsightsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <ContextBar />
      <FilterBar show={["countries"]} note="Country rules run for the selected countries. The 30-day rule runs for the selected place." />
      <InsightsFeed />
      <Panel
        id="how"
        title="How insights are produced"
        description="Insights are statistical detections from fixed, versioned rules. They state what the numbers show and do not explain causes. No AI is involved."
        className="mt-6"
      >
        <ul className="-mx-4 divide-y divide-line border-y border-line">
          {Object.values(RULES).map((r) => (
            <li key={r.id} className="px-4 py-2.5">
              <p className="text-small font-medium text-ink">
                {r.name} <span className="font-mono text-micro font-normal text-ink-3">({r.id} v{r.version})</span>
              </p>
              <p className="text-small text-ink-2">{r.description}</p>
            </li>
          ))}
        </ul>
      </Panel>
    </PageContainer>
  );
}
