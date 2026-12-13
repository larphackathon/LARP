import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { ContextBar } from "@/modules/context-bar";
import { FilterBar } from "@/components/workspace/filter-bar";
import { AnalyticsWorkspace } from "./analytics-workspace";

const page = findNavItem("/analytics");
export const metadata: Metadata = { title: page.label };

export default function AnalyticsPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <ContextBar />
      <FilterBar show={["countries", "period", "resolution"]} note="the place applies to place datasets" />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <AnalyticsWorkspace />
        <section aria-labelledby="rules-title" className="rounded-panel border border-line bg-surface p-4 xl:col-span-12">
          <h2 id="rules-title" className="text-h3 font-semibold">
            Rules every analysis here follows
          </h2>
          <ul className="mt-3 grid gap-2.5 text-small text-ink-2 md:grid-cols-2">
            <li>An anomaly is always shown with its baseline period named; values on different baselines are never compared.</li>
            <li>Series share an axis only when indicator, unit, resolution and kind match; otherwise the comparison is refused with the reason.</li>
            <li>Gaps stay gaps. Nothing is interpolated, and a period with too few values has no aggregate.</li>
            <li>&ldquo;Significant&rdquo; is said only when a test was run, and the test is named next to the result.</li>
            <li>Ranges come only from a provider field or a documented method. No invented confidence.</li>
            <li>Correlation is reported with its caveats and never presented as a cause.</li>
          </ul>
        </section>
      </div>
    </PageContainer>
  );
}
