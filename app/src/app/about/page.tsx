import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { RiskBadge } from "@/components/sachet/risk-badge";
import { ESTIMATE_NOTICE, RISK_LEVEL_META, RISK_ORDER } from "@/core/sachet";
import { SourceList } from "./source-list";

const page = findNavItem("/about");
export const metadata: Metadata = { title: page.label };

const FUTURE = [
  "Nepali-language interface",
  "Offline mode",
  "Road-network routing (route checks use a drawn line)",
  "Real SMS, email, push or broadcast delivery (never in this prototype)",
  "Machine-learning prediction",
  "Local-level and ward boundaries (need a licensed source)",
];

export default function AboutPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel id="what" title="What Sachet is" className="xl:col-span-7">
          <div className="flex max-w-[70ch] flex-col gap-2 text-body text-ink-2">
            <p>
              Sachet is a hazard intelligence and early-warning <strong className="text-ink">prototype</strong> for Nepal. It shows what is observed, forecast or
              historically recorded near a place, explains why each hazard gets its level of concern, and demonstrates how a verified incident could become an
              approved alert.
            </p>
            <p>
              It covers all of Nepal. Chitwan District is the worked example for demo records, not a limit. Where a source has no coverage, the app says so
              instead of implying there is nothing to report.
            </p>
            <p>
              Sachet&apos;s levels are its own estimates: {ESTIMATE_NOTICE} For official warnings, follow the Department of Hydrology and Meteorology, the
              National Disaster Risk Reduction and Management Authority and local authorities.
            </p>
          </div>
        </Panel>
        <Panel id="levels" title="How levels are shown" description="Shape and words carry the level; colour only reinforces it." className="xl:col-span-5">
          <ul className="flex flex-col gap-2.5">
            {[...RISK_ORDER].reverse().map((l) => (
              <li key={l}>
                <RiskBadge level={l} />
                <p className="mt-0.5 text-small text-ink-3">{RISK_LEVEL_META[l].meaning}</p>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id="sources" title="Data sources and feed status" description="Read from the database. Placeholder sources are listed so it is clear what is not connected." className="xl:col-span-12">
          <SourceList />
        </Panel>
        <Panel id="future" title="Future work" description="Not in this prototype. Listed so nothing implies otherwise." className="xl:col-span-12">
          <ul className="grid grid-cols-1 gap-x-6 gap-y-1 text-body text-ink-2 sm:grid-cols-2">
            {FUTURE.map((f) => (
              <li key={f} className="flex gap-2">
                <span aria-hidden="true" className="text-ink-3">
                  ○
                </span>
                {f}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </PageContainer>
  );
}
