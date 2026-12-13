"use client";

import { getIndicator } from "@/core/indicators";
import { MetricCard } from "@/components/ui/metric-card";
import { Panel } from "@/components/ui/panel";
import { useApi } from "@/lib/use-api";
import type { ObservationsResponse } from "@/lib/api-types";
import { countKinds, useLedgerReport } from "./evidence-ledger";

function useLatest(indicator: string) {
  return useApi<ObservationsResponse>(`/api/observations?indicator=${indicator}&mode=current`);
}

/** Global climate signals that do not depend on the place: GISTEMP anomaly and Mauna Loa CO₂. */
export function GlobalContext({ className }: { className?: string }) {
  const temp = useLatest("global_temperature_anomaly");
  const co2 = useLatest("co2_concentration");
  const recs = [temp, co2].map((s) => (s.status === "ready" ? (s.data.records.at(-1) ?? null) : null));
  useLedgerReport("global", temp.status === "ready" && co2.status === "ready" ? countKinds(recs) : {});
  return (
    <Panel
      id="global"
      title="Global context"
      description="Monthly records published by NASA and NOAA. They describe the planet, not the selected place."
      className={className}
      bodyClassName="p-0"
    >
      <div className="grid grid-cols-1 gap-px border-t border-line bg-line sm:grid-cols-2 [&>*]:bg-surface">
        {[
          { code: "global_temperature_anomaly", s: temp },
          { code: "co2_concentration", s: co2 },
        ].map(({ code, s }) => (
          <MetricCard
            key={code}
            indicator={getIndicator(code)!}
            record={s.status === "ready" ? (s.data.records.at(-1) ?? null) : null}
            loading={s.status === "loading" || s.status === "idle"}
            unavailableReason={s.status === "error" ? s.error : s.data?.unavailableReason}
          />
        ))}
      </div>
    </Panel>
  );
}
