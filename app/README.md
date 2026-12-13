# Climate Intelligence Platform: app

The Next.js application for the platform described in `../CLAUDE.md` and `../docs/`. This build is the
application shell and design system (Prompt 02). It connects to no data source or AI provider yet.

## Run it

Needs Node.js 22 or later.

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm run lint
npm run typecheck
```

No environment variables are needed for this build. `.env.example` lists the names later phases will use.
Copy it to `.env.local`; never commit real keys.

## Where things are

| Path | What |
| --- | --- |
| `src/app/*` | One folder per route; see `docs/routes.md` |
| `src/config/navigation.ts` | Route and navigation registry |
| `src/core/` | Data kinds, provenance record type, indicator and source catalogues |
| `src/components/shell/` | Sidebar, header, drawer, search, notices, theme |
| `src/components/ui/` | Reusable components; see `docs/design-system.md` and `/design-system` |
| `src/modules/` | Dashboard modules |
| `src/lib/sample-data.ts` | The only sample data; always rendered with a "Sample data" badge |

## Data honesty

There is no live data in this build. Indicator cards show "Unavailable". The one chart uses unitless sample
values, labelled "Sample data" and hatched. Source facts come from `../docs/data-sources.md`.
