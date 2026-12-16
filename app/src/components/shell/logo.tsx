import Image from "next/image";
import Link from "next/link";
import { site } from "@/config/site";

/**
 * The Sachet brand lockup, used exactly as supplied in the brand kit (public/brand): the files are
 * never recoloured or redrawn. Light themes show the colour lockup, dark themes the on-dark one;
 * globals.css switches between them from <html data-scheme>.
 */
export function Logo({ height = 32, caption = false }: { height?: number; caption?: boolean }) {
  const width = Math.round((height * 206.06) / 64);
  return (
    <Link href="/" className="flex min-w-0 flex-col justify-center rounded-control" aria-label={`${site.name}, go to dashboard`}>
      <Image
        src="/brand/sachet_logo_horizontal_color.svg"
        alt=""
        width={width}
        height={height}
        unoptimized
        priority
        className="logo-on-light"
      />
      <Image
        src="/brand/sachet_logo_horizontal_on-dark.svg"
        alt=""
        width={width}
        height={height}
        unoptimized
        priority
        className="logo-on-dark"
      />
      {caption && <span className="mt-1 block truncate font-mono text-micro text-ink-3">{site.workspace}</span>}
    </Link>
  );
}
