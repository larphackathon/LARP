import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Bell,
  BookOpenText,
  LogIn,
  MessageSquareWarning,
  Info,
  LayoutDashboard,
  Map as MapIcon,
  ScrollText,
  ChartLine,
  Database,
  Gauge,
  Globe,
  Lightbulb,
  MapPinned,
  MessageSquareText,
  SwatchBook,
  Sprout,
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
    id: "sachet",
    label: "Sachet",
    items: [
      {
        href: "/",
        label: "Dashboard",
        description: "Hazard intelligence for Nepal: what is recorded, forecast or reported, with every source, time and gap shown.",
        icon: LayoutDashboard,
        keywords: ["home", "sachet", "nepal", "hazard", "summary", "overview", "dashboard"],
        phase: 2,
      },
      {
        href: "/map",
        label: "Hazard map",
        description: "Hazard layers for all of Nepal, a place check that explains every level, and a manual route check. Estimates, never official warnings.",
        icon: MapIcon,
        keywords: ["map", "districts", "provinces", "nepal", "route", "place", "check", "layers", "legend"],
        phase: 4,
      },
      {
        href: "/field",
        label: "Field safety",
        description: "For farmers and outdoor workers: what is known about rain, rivers, landslides, wildlife and air for an area, in plain words.",
        icon: Sprout,
        keywords: ["field", "farm", "farmer", "outdoor", "work", "safety", "mobile", "agriculture"],
        phase: 4,
      },
      {
        href: "/incidents",
        label: "Incidents",
        description: "A timeline of incidents, forecasts and assessments, each labelled with where it came from, which date it shows and whether anyone checked it.",
        icon: ScrollText,
        keywords: ["incidents", "reports", "wildlife", "flood", "timeline", "verified"],
        phase: 2,
      },
      {
        href: "/alerts",
        label: "Alert centre",
        description: "Demonstration alerts with approval, expiry and all-clear. Nothing is ever sent.",
        icon: Bell,
        keywords: ["alerts", "warnings", "advisory", "watch", "demo"],
        phase: 5,
      },
      {
        href: "/report",
        label: "Report a hazard",
        description: "Tell Sachet what you saw. Reports stay unverified until a verifier checks them, and no contact details are collected.",
        icon: MessageSquareWarning,
        keywords: ["report", "submit", "community", "wildlife", "flood", "fire"],
        phase: 5,
      },
      {
        href: "/ops",
        label: "Operations",
        description: "Feed health, ingestion heartbeat and the audit trail, for demo operators and admins.",
        icon: Activity,
        keywords: ["health", "heartbeat", "feeds", "audit", "operator", "status"],
        phase: 5,
      },
      {
        href: "/login",
        label: "Demo sign-in",
        description: "Sign in as one of the fictional demo accounts to try the verification and alert workflow.",
        icon: LogIn,
        keywords: ["sign in", "login", "account", "role", "demo"],
        phase: 5,
      },
      {
        href: "/about",
        label: "About and sources",
        description: "What Sachet is, what it covers, where each data source stands and what is still future work.",
        icon: Info,
        keywords: ["about", "sources", "coverage", "limitations", "licence", "feed health"],
        phase: 2,
      },
    ],
  },
  {
    id: "monitor",
    label: "Climate context",
    items: [
      {
        href: "/climate",
        label: "Command center",
        description: "Atmospheric, climate change, environmental and energy indicators, each with its period, kind, comparison, trend and source.",
        icon: Gauge,
        keywords: ["climate", "global", "overview", "indicators", "command center"],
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
