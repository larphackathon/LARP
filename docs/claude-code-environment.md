# Claude Code environment

How Claude Code is set up for this repository: project instructions, project skills, plugins and connectors.
Checked on 13 Dec 2026 against the Claude Code docs and Anthropic's official plugin directory. Re-check before
relying on it, because these products change often.

## What loads where

| Piece | Lives in | Loads in a claude.ai project thread | Loads in local Claude Code |
| --- | --- | --- | --- |
| Project instructions | `CLAUDE.md` (repo root) | Yes, at thread start | Yes, at session start |
| Project skills | `.claude/skills/<name>/SKILL.md` | Yes ([except some older threads](https://code.claude.com/docs/en/claude-projects.md#threads-that-skip-repository-skills)) | Yes |
| Plugins | Your claude.ai account ([claude.ai/customize/plugins](https://claude.ai/customize/plugins)) for cloud; `/plugin` or `claude plugin install` locally | Account plugins only | Locally installed plugins |
| MCP connectors | claude.ai account ([claude.ai/customize/connectors](https://claude.ai/customize/connectors)) | Yes | Yes, when signed in with the same account |
| `.mcp.json`, hooks and permissions in `.claude/settings.json` | Repo | No | Yes |

Source: [What threads pick up from your repositories](https://code.claude.com/docs/en/claude-projects.md#what-threads-pick-up-from-your-repositories)
and [Install a plugin](https://code.claude.com/docs/en/plugins/install.md). Because project threads ignore
repository settings, this repository has no `.claude/settings.json` and no `.mcp.json`.

## Project skills

Ten skills, each a single `SKILL.md` with `name` and `description` frontmatter. Claude sees every skill's name
and description and loads a skill's full text when a task matches. `CLAUDE.md` has a routing table that maps
common tasks to the smallest set of skills.

| Skill | Use it for |
| --- | --- |
| `climate-data-research` | Vetting providers: docs, auth, limits, licence, coverage |
| `climate-data-validation` | Checks before display: time, units, ranges, duplicates, outliers, freshness |
| `weather-intelligence` | Weather data and analysis |
| `air-quality-intelligence` | Concentrations, AQI scales, stations, health messaging |
| `agricultural-intelligence` | Soil, irrigation, GDD, NDVI, crop-specific risk |
| `climate-risk-assessment` | Cross-domain conclusions graded by evidence |
| `climate-visualisation-and-mapping` | Maps, charts, legends, accessibility |
| `climate-api-integration` | Adapters, caching, limits, secrets, fixtures |
| `climate-science-and-source-verification` | Claims, formulas, citations, AI output |
| `climate-project-quality-and-demo` | Whole-app review and demo readiness |

### Check that they load

- In a session in this repo, type `/` and look for the skill names, or ask "What skills are available?".
- Run `/context` (local CLI) to see the skills listing and that `CLAUDE.md` is loaded. Run `/memory` to see
  which instruction files are loaded.
- Ask a domain task such as "improve the AQI card" and check that Claude names `air-quality-intelligence`.

## Plugins

All entries below are in Anthropic's official directory (`claude-plugins-official` marketplace,
[marketplace.json](https://github.com/anthropics/claude-plugins-official/blob/main/.claude-plugin/marketplace.json)).

| Plugin | Publisher | What it adds | Status on the account (13 Dec 2026) | Notes |
| --- | --- | --- | --- | --- |
| playwright | Microsoft | MCP server for browser automation (`npx @playwright/mcp@latest`) | Enabled | UI checks and smoke tests |
| superpowers | obra (community, listed in the official directory) | Process skills: brainstorming, TDD, debugging, plans | Enabled | |
| frontend-design | Anthropic | Frontend design skill | Enabled | |
| vercel | Vercel | Deployment skills and agents | Enabled | Vercel connector is also connected |
| security-guidance | Anthropic | Hooks: pattern warnings on edits, LLM diff review on stop, commit reviewer | Approved, offered for install | Uses extra tokens. Its hooks need Python on the machine |
| context7 | Upstash | Remote MCP (`mcp.context7.com`) for current library docs | Approved, offered for install | Asks you to sign in to Context7 |
| code-review | Anthropic | `/code-review` command for PRs with several review agents | Approved, offered for install | Overlaps the built-in `/code-review` |
| code-simplifier | Anthropic | Code simplification agent | Approved, offered for install | Overlaps the built-in `/simplify` |

Also enabled: "Code Review" by 16urls, a community plugin and not Anthropic's. It duplicates the built-in
`/code-review`, so turn it off at claude.ai/customize/plugins unless you prefer it.

Not added, on purpose: the Supabase plugin (no database until Phase 6; the Supabase connector is already
connected), the GitHub plugin (`gh` already covers it), chrome-devtools-mcp (overlaps Playwright; add it later
if you need performance traces), typescript-lsp (local only).

### Install from a local terminal

For Claude Code on your own computer, from the
[official docs](https://code.claude.com/docs/en/plugins/install.md):

```bash
claude plugin install security-guidance@claude-plugins-official
claude plugin install context7@claude-plugins-official
claude plugin install code-review@claude-plugins-official
claude plugin install code-simplifier@claude-plugins-official
claude plugin install playwright@claude-plugins-official
```

Inside a session, `/plugin install <name>@claude-plugins-official` does the same. On a machine where no
interactive session has run yet, first run `claude plugin marketplace add anthropics/claude-plugins-official`.

## Connectors and integrations are different things

| Service | What it is here | Used by the app? |
| --- | --- | --- |
| AccuWeather, Tomorrow.io | Chat connectors that show widgets to you | No. Never copy their values into the app |
| Supabase, Vercel, Sentry, Figma | Connectors for development work | No. Read-only use; no production changes without approval |
| Context7, Playwright | Plugins for development | No |
| Open-Meteo, NASA POWER, OpenAQ, NOAA, OWID, GISTEMP | App adapters in `app/src/adapters/` (data engine) | Yes, through `/api` routes only |
| SoilGrids, NASA Earthdata, Copernicus, Earth Engine | Candidate app sources | Not yet. Research with `climate-data-research` first; heavy ones run as batch jobs |

No directory connector was found for Open-Meteo, OpenAQ, NASA POWER or SoilGrids, and none is needed: the app
calls them through its own adapters.

## Security notes

- Plugins with hooks (security-guidance) run commands on your machine in local sessions. Review a plugin's
  source before installing anything that is not in the official directory.
- No credentials are stored in `.claude/`. Keys stay in server env vars and in the cloud environment's
  secrets.
- Skills are plain instructions and grant no extra permissions (none sets `allowed-tools`).
