import type { LucideIcon } from "lucide-react";
import {
  BookOpenText,
  ChartLine,
  Database,
  Gauge,
  Globe,
  Lightbulb,
  MapPinned,
  MessageSquareText,
  SwatchBook,
} from "lucide-react";

/**
 * Central route and navigation registry. The sidebar, mobile drawer, global search and
 * docs/routes.md all read from here. To add a module: add one entry and create its page.
 */
export interface NavItem {
  href: string;
  label: string;
  /** One line used as the page subtitle and in search results */
  description: string;
  icon: LucideIcon;
  /** Extra words that should find this page in search */
  keywords: string[];
  /** Development phase that delivers the page's full functionality (docs/roadmap.md) */
  phase: number;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "monitor",
    label: "Monitor",
    items: [
      {
        href: "/",
        label: "Command center",
        description: "Atmospheric, climate change, environmental and energy indicators, each with its period, kind, comparison, trend and source.",
        icon: Gauge,
        keywords: ["home", "dashboard", "overview", "indicators", "summary", "command center"],
        phase: 4,
      },
      {
        href: "/overview",
        label: "Geographic comparison",
        description: "Countries side by side, rankings within one year, regional trends, cross-country relationships and two places compared.",
        icon: Globe,
        keywords: ["world", "regions", "compare", "global", "countries", "ranking", "per capita"],
        phase: 4,
      },
      {
        href: "/geographic",
        label: "Geographic intelligence",
        description: "Pick a place and see map layers with their sources.",
        icon: MapPinned,
        keywords: ["map", "location", "place", "coordinates", "layers"],
        phase: 3,
      },
    ],
  },
  {
    id: "analyse",
    label: "Analyse",
    items: [
      {
        href: "/explorer",
        label: "Data explorer",
        description: "Browse every indicator and source, with units, kinds and limits.",
        icon: Database,
        keywords: ["catalogue", "datasets", "indicators", "sources", "browse"],
        phase: 2,
      },
      {
        href: "/analytics",
        label: "Historical analytics",
        description: "Time series with aggregation, moving averages, trends, baselines, seasonality, distributions and correlations.",
        icon: ChartLine,
        keywords: ["trends", "time series", "anomaly", "baseline", "chart", "statistics", "seasonal", "correlation"],
        phase: 4,
      },
    ],
  },
  {
    id: "act",
    label: "Interpret",
    items: [
      {
        href: "/assistant",
        label: "AI assistant",
        description: "Ask questions answered only from cited data records.",
        icon: MessageSquareText,
        keywords: ["ai", "chat", "ask", "gemini", "claude", "question"],
        phase: 4,
      },
      {
        href: "/insights",
        label: "Climate insights",
        description: "Developments flagged by transparent, reproducible statistical rules, each with its baseline, numbers and limits.",
        icon: Lightbulb,
        keywords: ["insights", "detections", "unusual", "rules", "changes"],
        phase: 4,
      },
    ],
  },
  {
    id: "reference",
    label: "Reference",
    items: [
      {
        href: "/methodology",
        label: "Methodology and sources",
        description: "Data kinds, sources, licences and how values are checked.",
        icon: BookOpenText,
        keywords: ["about", "methodology", "data sources", "licence", "attribution"],
        phase: 1,
      },
      {
        href: "/design-system",
        label: "Design system",
        description: "Tokens and reusable components used across the platform.",
        icon: SwatchBook,
        keywords: ["components", "tokens", "styles", "ui"],
        phase: 1,
      },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export function findNavItem(href: string): NavItem {
  const item = NAV_ITEMS.find((i) => i.href === href);
  if (!item) throw new Error(`Route ${href} is not registered in config/navigation.ts`);
  return item;
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
