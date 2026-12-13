/**
 * Documentation of every analytical method the platform applies. The UI's Source and
 * Methodology panels, the methodology page and the AI-ready summaries all read these entries, so
 * the explanation a person sees is the same one the code follows (src/services/stats.ts).
 */
export type MethodId =
  | "latest_value"
  | "previous_period"
  | "year_over_year"
  | "baseline_comparison"
  | "selection_mean_comparison"
  | "moving_average"
  | "linear_trend"
  | "monthly_climatology"
  | "seasonal_decomposition"
  | "outliers"
  | "distribution"
  | "correlation"
  | "temporal_aggregation"
  | "ranking"
  | "insight_rules"
  | "area_weighted_mean"
  | "hotspot_screening";

export interface MethodDoc {
  id: MethodId;
  name: string;
  /** 1. What is calculated */
  what: string;
  /** 3. Assumptions */
  assumptions: string[];
  /** 4. How missing observations are handled */
  missing: string;
  /** 5. Limitations */
  limitations: string[];
  reference?: { label: string; url?: string };
}

export const METHODS: Record<MethodId, MethodDoc> = {
  latest_value: {
    id: "latest_value",
    name: "Latest available value",
    what: "The most recent period in the selection that has a value. Its valid period is shown, not the time we fetched it.",
    assumptions: ["The provider's most recent published period is complete."],
    missing: "Periods published as missing are skipped; the value shown is the latest one that exists, with its own date.",
    limitations: ["For yearly and monthly datasets the latest value can be months or more than a year old. It is never 'live'."],
  },
  previous_period: {
    id: "previous_period",
    name: "Change from the previous period",
    what: "Latest value minus the value of the period immediately before it at the same resolution (day, month, season or year), as an absolute and a percentage change.",
    assumptions: ["Both periods come from the same dataset, place and resolution."],
    missing: "If the immediately preceding period has no value, no comparison is made. We never skip back further silently.",
    limitations: [
      "Month-to-month and day-to-day changes in seasonal variables mostly reflect the seasonal cycle, not climate change.",
      "Percentage change is not given when the earlier value is zero or the sign changes (for example anomalies crossing zero).",
    ],
  },
  year_over_year: {
    id: "year_over_year",
    name: "Year-over-year change",
    what: "Latest value minus the value for the same calendar period one year earlier (same month, season or day).",
    assumptions: ["Same dataset, place and resolution in both years."],
    missing: "No comparison if the same period a year earlier has no value.",
    limitations: ["One year apart says little about long-term change: natural variability (for example El Niño) dominates single-year differences."],
  },
  baseline_comparison: {
    id: "baseline_comparison",
    name: "Comparison with a baseline period",
    what: "Latest value minus the mean of the same calendar period (or of all years, for annual data) over a named baseline range of years.",
    assumptions: ["The baseline period is long enough to represent typical conditions (30 years is the WMO convention for climate normals)."],
    missing: "The baseline mean is computed only when at least 80% of the expected baseline values exist; otherwise the comparison is not made.",
    limitations: [
      "Different datasets use different baselines (GISTEMP 1951–1980; many reports 1850–1900 or 1991–2020). Values on different baselines are never compared directly.",
      "Provider anomalies are already relative to the provider's baseline; we do not subtract a second baseline from them.",
    ],
    reference: { label: "WMO Guidelines on the Calculation of Climate Normals (WMO-No. 1203, 2017)", url: "https://library.wmo.int/idurl/4/55797" },
  },
  selection_mean_comparison: {
    id: "selection_mean_comparison",
    name: "Comparison with the selected period's average",
    what: "Latest value minus the mean of all other values in the selection for the same calendar period (same month for monthly data; all years for annual data).",
    assumptions: ["The selected period is stated next to the result; it is not a climate normal unless it spans 30 years."],
    missing: "Missing values are excluded from the mean; the number of values used is reported.",
    limitations: ["Short selections give unstable averages. This is a description of the selection, not a climate anomaly."],
  },
  moving_average: {
    id: "moving_average",
    name: "Trailing moving average",
    what: "Mean of each value and the values before it over a fixed window (for example 12 months or 10 years), plotted at the window's last period.",
    assumptions: ["Values are evenly spaced in time."],
    missing: "A window that contains any missing value has no average: averaging across a gap would change what the window means.",
    limitations: ["A trailing average lags the data by about half the window. It smooths, it does not predict."],
  },
  linear_trend: {
    id: "linear_trend",
    name: "Linear trend with autocorrelation-adjusted significance",
    what: "Ordinary least squares slope against time (reported per decade), its standard error, and a two-sided t-test of whether the slope differs from zero at the 5% level.",
    assumptions: [
      "Change is approximately linear over the selected period.",
      "Residual autocorrelation is approximately lag-1 (AR(1)); the effective sample size n·(1−r1)/(1+r1) replaces n in the test.",
    ],
    missing: "Missing values are excluded; time is the midpoint of each period, so gaps do not shift the slope. At least 10 values are required.",
    limitations: [
      "Computed only for annual series, or monthly and daily series spanning at least 10 years, so the seasonal cycle does not pose as a trend.",
      "A significant slope says the change is unlikely to be zero over this period. It does not identify the cause or predict future values.",
      "The result depends on the start and end years chosen.",
    ],
    reference: { label: "Santer et al. (2000), Statistical significance of trends and trend differences in layer-average atmospheric temperature time series, J. Geophys. Res. 105(D6)" },
  },
  monthly_climatology: {
    id: "monthly_climatology",
    name: "Monthly climatology and seasonal pattern",
    what: "Mean of each calendar month over the selected years, and each year's monthly values drawn against it.",
    assumptions: ["The selected years are representative; the period is stated with the result."],
    missing: "A calendar month gets a mean only when at least 80% of the selected years have a value for it.",
    limitations: ["A climatology from a short or recent period is not a 30-year climate normal."],
  },
  seasonal_decomposition: {
    id: "seasonal_decomposition",
    name: "Classical seasonal decomposition",
    what: "Splits a monthly series into a trend (2×12 centred moving average), a fixed seasonal effect for each calendar month, and a residual.",
    assumptions: ["The seasonal pattern is additive and the same every year."],
    missing: "Needs at least 36 consecutive months with no gaps; otherwise it is not computed.",
    limitations: ["Assumes a constant seasonal cycle; the first and last six months have no trend value.", "Only offered for monthly series where a seasonal cycle is physically expected."],
  },
  outliers: {
    id: "outliers",
    name: "Robust outlier screening",
    what: "Flags values whose robust z-score, 0.6745·(x − median)/MAD, exceeds 3.5 in absolute value within the selection.",
    assumptions: ["Most values in the selection are typical; the median and MAD resist the influence of a few extremes."],
    missing: "Missing values are ignored. Needs at least 8 values.",
    limitations: [
      "An outlier is unusual relative to this selection only. In a series with a strong seasonal cycle or trend, extremes may be expected.",
      "Flags are for review; nothing is removed from the data or the chart.",
    ],
    reference: { label: "Iglewicz and Hoaglin (1993), How to Detect and Handle Outliers, ASQC" },
  },
  distribution: {
    id: "distribution",
    name: "Distribution of values",
    what: "Histogram of the values in the selection with equal-width bins (Freedman–Diaconis rule), with the median and 10th and 90th percentiles.",
    assumptions: ["Values in the selection are of the same kind and resolution."],
    missing: "Missing values are not counted.",
    limitations: ["Values in a time series are not independent; the histogram describes this selection, not a probability of future values."],
  },
  correlation: {
    id: "correlation",
    name: "Pearson correlation",
    what: "Linear correlation r between two compatible series over the periods both have values, with a two-sided t-test at the 5% level. For series over time, r is also given for year-to-year changes (first differences).",
    assumptions: ["The relationship is approximately linear. Pairs are independent (rarely true over time, hence the first-difference check)."],
    missing: "Periods missing in either series are dropped; at least 8 complete pairs are required.",
    limitations: [
      "Correlation is not causation. Two series that both trend over time correlate strongly even with no connection between them.",
      "Cross-country correlations describe countries, not people or places within them.",
    ],
  },
  temporal_aggregation: {
    id: "temporal_aggregation",
    name: "Temporal aggregation",
    what: "Daily or monthly values combined into monthly, seasonal (DJF, MAM, JJA, SON) or annual values: sums for precipitation, means otherwise. Done on the server.",
    assumptions: ["Inputs come from one source, place and kind; records from different sources are never combined."],
    missing: "From daily values, a period gets a value only when at least 80% of its days exist. From monthly values, every month must exist (a year missing two months of a seasonal variable would be biased). Otherwise the period is empty with a flag stating the count.",
    limitations: ["Where a provider publishes its own annual figure (GISTEMP), that is used instead of ours.", "Seasons are meteorological; December is counted with the following year's winter."],
  },
  ranking: {
    id: "ranking",
    name: "Ranking across countries",
    what: "Orders countries by their value for the same year. Countries whose latest value is from another year are listed but not ranked.",
    assumptions: ["All values come from the same dataset and definition."],
    missing: "Countries without a value for the ranking year are listed as unranked, with their own latest year.",
    limitations: [
      "Totals (for example total CO₂) rank large countries high; per-person, share and intensity indicators are normalised and usually fairer to compare.",
      "Territorial emissions exclude emissions embodied in imports.",
    ],
  },
  insight_rules: {
    id: "insight_rules",
    name: "Automated insight rules",
    what: "Fixed, versioned rules (ranks against the record, ranges of past changes) that flag a development worth a closer look. Each insight states the rule, the numbers and the baseline.",
    assumptions: ["The input dataset is complete for the periods the rule reads."],
    missing: "A rule that lacks the data it needs is reported as not run, with the reason.",
    limitations: [
      "A rule detects a statistical pattern. It does not establish a cause, and it is not a warning or forecast.",
      "Thresholds are conventions chosen for transparency, not scientific significance tests.",
    ],
  },
  area_weighted_mean: {
    id: "area_weighted_mean",
    name: "Area-weighted mean of grid points",
    what: "The mean of the sample grid points inside a region, each weighted by the cosine of its latitude, because a degree of longitude covers less ground towards the poles.",
    assumptions: ["Each grid point represents the cell around it; the 15° sample grid is coarse."],
    missing: "Points without a value are left out. A region needs at least two points with values; otherwise the nearest point within 1,200 km is shown and labelled as such.",
    limitations: [
      "A 15° grid cannot resolve small countries, coasts or mountains. It is a global overview, not a local value.",
    ],
  },
  hotspot_screening: {
    id: "hotspot_screening",
    name: "Hotspot screening flags",
    what: "Grid points that cross a published threshold (IMD heat wave 40 °C, IMD heavy rain 64.5 mm/day, WHO 2021 PM2.5 interim target 3, 37.5 µg/m³) are flagged, and neighbouring flagged points are grouped into one area.",
    assumptions: ["The thresholds are applied to modelled forecast values, not to station observations."],
    missing: "A rule whose input layer is unavailable is reported as not run. Rules that need keyed sources (fires, deforestation alerts) are listed as unavailable.",
    limitations: [
      "A flag is a screening signal for a closer look. It is not an official warning or alert.",
      "IMD thresholds were defined for Indian plains stations; elsewhere they are used only as a fixed reference.",
    ],
    reference: { label: "WHO global air quality guidelines (2021)", url: "https://www.who.int/publications/i/item/9789240034228" },
  },
};

export function methodDocs(ids: MethodId[]): MethodDoc[] {
  return [...new Set(ids)].map((id) => METHODS[id]);
}
