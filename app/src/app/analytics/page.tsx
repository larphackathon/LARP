import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { SampleTrendPanel } from "@/modules/sample-trend-panel";
import { AnalyticsWorkbench } from "./analytics-workbench";

const page = findNavItem("/analytics");
export const metadata: Metadata = { title: page.label };

export default function AnalyticsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <AnalyticsWorkbench />
        <SampleTrendPanel height={220} />
        <section aria-labelledby="rules-title" className="rounded-panel border border-line bg-surface p-4 xl:col-span-4">
          <h2 id="rules-title" className="text-h3 font-semibold">
            Rules every analysis follows
          </h2>
          <ul className="mt-3 space-y-2.5 text-small text-ink-2">
            <li>An anomaly is always shown with its baseline period named on the chart.</li>
            <li>Ranges come only from a provider field or a documented method. No invented confidence.</li>
            <li>Accuracy is reported per task against a named validation dataset, never as one platform-wide number.</li>
            <li>Ordinary weather data is never presented as a validated flood, landslide or disaster prediction.</li>
          </ul>
        </section>
      </div>
    </PageContainer>
  );
}
