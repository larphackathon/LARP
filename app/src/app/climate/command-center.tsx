"use client";

import { INDICATOR_FAMILIES, type IndicatorFamily } from "@/core/indicators";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { useCountryNames } from "@/components/workspace/filter-bar";
import { FamilyTable, useOverview } from "@/modules/command-overview";
import { GeoSnapshot } from "@/modules/geo-snapshot";
import { CountrySeriesPanel, SeriesPanel } from "@/modules/series-panel";
import { TrendPanel } from "@/modules/trend-panel";

const FAMILY_ORDER: IndicatorFamily[] = ["atmospheric", "climate_change", "environmental", "energy"];

/**
 * The command center: four analytical sections, each a metric table plus the charts that answer
 * its main question. Every section obeys the shared filters (category, provider, availability,
 * countries, place, period).
 */
export function CommandCenter() {
  const overview = useOverview();
  const { filters } = useWorkspace();
  const names = useCountryNames();
  const shown = FAMILY_ORDER.filter((f) => !filters.families.length || filters.families.includes(f));
  const providerOk = (ids: string[]) => !filters.providers.length || ids.some((id) => filters.providers.includes(id));
  const operationalOnlyHidden = filters.availability === "pending";

  return (
    <div className="space-y-8">
      {shown.map((family) => (
        <section key={family} aria-labelledby={`sec-${family}`}>
          <h2 id={`sec-${family}`} className="mb-3 text-h2 font-semibold">
            {INDICATOR_FAMILIES[family]} intelligence
          </h2>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <FamilyTable family={family} overview={overview} />
            {!operationalOnlyHidden && family === "atmospheric" && providerOk(["open-meteo-archive", "nasa-power"]) && (
              <>
                <TrendPanel />
                <div className="xl:col-span-4">
                  <GeoSnapshot />
                </div>
              </>
            )}
            {!operationalOnlyHidden && family === "climate_change" && (
              <>
                {providerOk(["nasa-gistemp"]) && (
                  <SeriesPanel
                    id="gistemp-annual"
                    className="xl:col-span-6"
                    title="Global surface temperature: annual anomaly since 1880"
                    description="NASA GISTEMP v4, January–December means as published, °C relative to the 1951–1980 average. Bars above zero are warmer than that average."
                    query="indicator=global_temperature_anomaly&mode=series&aggregate=annual"
                    chart="diverging"
                    baselineLabel="the 1951–1980 average"
                    ledgerKey="cc-gistemp"
                  />
                )}
                {providerOk(["noaa-gml-co2"]) && (
                  <SeriesPanel
                    id="co2-monthly"
                    className="xl:col-span-6"
                    title="Atmospheric CO₂ at Mauna Loa, monthly since 1958"
                    description="NOAA GML monthly means (observed at one station). The yearly wave is the seasonal cycle of plant growth; the 12-month average shows the rise beneath it."
                    query="indicator=co2_concentration&mode=series"
                    chart="line"
                    ledgerKey="cc-co2"
                  />
                )}
                {providerOk(["owid"]) && (
                  <CountrySeriesPanel
                    id="emissions-pc"
                    className="xl:col-span-12"
                    indicator="co2_emissions_per_capita"
                    countries={filters.countries}
                    names={names}
                    from="1990-01-01"
                    title="Fossil CO₂ emissions per person since 1990, selected countries"
                    description="Territorial emissions from fossil fuels and industry divided by population (Global Carbon Budget via Our World in Data). Per person, so countries of different size can share one axis."
                  />
                )}
              </>
            )}
            {!operationalOnlyHidden && family === "energy" && providerOk(["owid"]) && (
              <>
                <CountrySeriesPanel
                  id="renewables"
                  className="xl:col-span-6"
                  indicator="renewable_share_electricity"
                  countries={filters.countries}
                  names={names}
                  from="2000-01-01"
                  title="Renewable share of electricity generation since 2000"
                  description="Solar, wind, hydro, bioenergy, geothermal, wave and tidal as a share of generation (Ember, Energy Institute via OWID)."
                />
                <CountrySeriesPanel
                  id="intensity"
                  className="xl:col-span-6"
                  indicator="carbon_intensity_electricity"
                  countries={filters.countries}
                  names={names}
                  from="2000-01-01"
                  title="Carbon intensity of electricity since 2000"
                  description="Lifecycle greenhouse gas emissions per kWh generated (Ember via OWID). Lower means less CO₂-equivalent per unit of electricity."
                />
              </>
            )}
          </div>
        </section>
      ))}
      {!shown.length && <p className="text-small text-ink-3">No category selected matches the filters. Reset the filters to see every section.</p>}
    </div>
  );
}
