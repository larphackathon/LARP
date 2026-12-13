import type { Metadata } from "next";
import { Lightbulb } from "lucide-react";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/states";

const page = findNavItem("/insights");
export const metadata: Metadata = { title: page.label };

// From docs/requirements.md (module catalogue) and docs/roadmap.md
const MODULES = [
  { name: "Current conditions", shows: "Latest values for the topic's indicators at the selected place", phase: 3 },
  { name: "Forecast", shows: "Multi-day forecast for weather-linked indicators", phase: 3 },
  { name: "Historical trend", shows: "Long time series and anomalies against a baseline period", phase: 3 },
  { name: "Regional comparison", shows: "One indicator across regions or places", phase: 3 },
  { name: "AI assistant", shows: "Grounded questions and answers with citations", phase: 4 },
  { name: "Predictive modules", shows: "Only tasks with a validation dataset; results published per task", phase: 5 },
  { name: "Community reports", shows: "Moderated observations from people on the ground", phase: 6 },
  { name: "Insights", shows: "Narrative summaries built from data records", phase: 7 },
];

export default function InsightsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Panel id="insights" title="No insights yet" className="lg:col-span-7">
          <EmptyState title="Insights need evidence first" icon={Lightbulb}>
            An insight here will always say what the data shows, what it means for the person reading, what to do,
            and how sure we are, with links to the records behind it. Insights are built in Phase 7, once data
            records and the assistant exist. Recommended actions will come from the topic config, written and cited
            by the team, not invented by the model.
          </EmptyState>
        </Panel>
        <Panel id="roadmap" title="Modules on the way" description="From the approved module catalogue and roadmap." className="lg:col-span-5">
          <ul className="-mx-4 divide-y divide-line border-y border-line">
            {MODULES.map((m) => (
              <li key={m.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-2.5">
                <span>
                  <span className="block text-body font-medium text-ink">{m.name}</span>
                  <span className="block text-small text-ink-3">{m.shows}</span>
                </span>
                <span className="font-mono text-micro text-ink-2">Phase {m.phase}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </PageContainer>
  );
}
