import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { INDICATOR_CATEGORIES, INDICATORS } from "@/core/indicators";
import { getSource } from "@/core/sources";
import { KindBadge } from "@/components/ui/kind-badge";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { CountryComparison } from "./country-comparison";
import { GlobalSeries } from "./global-series";

const page = findNavItem("/overview");
export const metadata: Metadata = { title: page.label };

export default function OverviewPage() {
  const categories = Object.entries(INDICATOR_CATEGORIES) as [keyof typeof INDICATOR_CATEGORIES, string][];
  return (
    <PageContainer>
      <PageHeader item={page} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <GlobalSeries
          indicator="global_temperature_anomaly"
          aggregate="annual"
          title="Global surface temperature anomaly, yearly since 1880"
          description="NASA GISTEMP v4 annual means, °C relative to 1951–1980. Historical record, not a forecast."
        />
        <GlobalSeries
          indicator="co2_concentration"
          aggregate="none"
          title="Atmospheric CO₂ at Mauna Loa, monthly since 1958"
          description="Monthly means in ppm. Observed at one station; the seasonal cycle is real, not noise."
        />
        <CountryComparison />
        <Panel
          id="coverage"
          title="What each indicator can tell you, and where it comes from"
          description="Coverage depends on the source: model grids are global, station networks are only where stations exist."
          className="xl:col-span-12"
        >
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-small">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-left text-micro text-ink-3">
                  <th scope="col" className="px-4 py-2 font-medium">Indicator</th>
                  <th scope="col" className="px-2 py-2 font-medium">Unit</th>
                  <th scope="col" className="px-2 py-2 font-medium">Kinds</th>
                  <th scope="col" className="px-4 py-2 font-medium">Coverage</th>
                </tr>
              </thead>
              {categories.map(([cat, label]) => {
                const rows = INDICATORS.filter((i) => i.category === cat);
                if (!rows.length) return null;
                return (
                  <tbody key={cat}>
                    <tr>
                      <th colSpan={4} scope="colgroup" className="bg-surface px-4 pt-3 pb-1 text-left text-micro font-medium text-ink-3">
                        {label}
                      </th>
                    </tr>
                    {rows.map((i) => (
                      <tr key={i.code} className="border-b border-line">
                        <th scope="row" className="px-4 py-2 text-left font-medium text-ink">
                          {i.name}
                          <span className="block font-mono text-micro font-normal text-ink-3">{i.code}</span>
                        </th>
                        <td className="px-2 py-2 font-mono text-ink-2">{i.unitLabel}</td>
                        <td className="px-2 py-2">
                          <span className="flex flex-wrap gap-1">
                            {i.kinds.map((k) => (
                              <KindBadge key={k} kind={k} compact />
                            ))}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-ink-2">
                          {i.sources.map((id) => {
                            const s = getSource(id);
                            return s ? (
                              <span key={id} className="block">
                                <span className="text-ink">{s.name}</span>: {s.coverage}
                              </span>
                            ) : null;
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                );
              })}
            </table>
          </div>
        </Panel>
      </div>
    </PageContainer>
  );
}
