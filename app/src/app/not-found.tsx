import Link from "next/link";
import { NAV_ITEMS } from "@/config/navigation";
import { PageContainer } from "@/components/ui/page";

export default function NotFound() {
  return (
    <PageContainer>
      <div className="max-w-xl rounded-panel border border-line bg-surface p-6">
        <p className="font-mono text-micro text-ink-3">404</p>
        <h1 className="mt-1 text-h1 font-semibold">This page does not exist</h1>
        <p className="mt-2 text-body text-ink-2">The address may be mistyped, or the page may have moved. These pages are available:</p>
        <ul className="mt-4 grid grid-cols-1 gap-1 sm:grid-cols-2">
          {NAV_ITEMS.map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="text-body font-medium text-accent hover:underline">
                {i.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </PageContainer>
  );
}
