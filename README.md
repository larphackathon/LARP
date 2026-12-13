# Climate Intelligence Platform

A modular, evidence-driven, AI-powered climate intelligence platform that can be configured around a different
climate subtopic in about 20 minutes.

Status: the app in [app/](app/README.md) has the shell and design system, a keyless climate data engine, the
command center and analytics, a map workspace (MapLibre, NASA GIBS, Hansen, JRC, OWID) and a Gemini assistant that
answers through read-only data tools (needs `GEMINI_API_KEY`).

**Sachet:** a Nepal hazard intelligence and early-warning prototype built on this platform, now the app's main
navigation. Stage 2 (database, seed, read API and pages) is in; see [STATE.md](STATE.md) and
[docs/sachet/](docs/sachet/ARCHITECTURE.md).

> **DEMO MODE — No real emergency messages are sent.** Sachet alerts are simulations, not official warnings.
> Governance: [docs/sachet/ALERT_GOVERNANCE.md](docs/sachet/ALERT_GOVERNANCE.md).

## See the demo

```bash
cd app
npm install
npm run dev        # http://localhost:3000
```

Optional: put `GEMINI_API_KEY=your-key` (from https://aistudio.google.com/apikey) in `app/.env.local` to switch on
the assistant. Everything else needs no keys.

## Documents

- [CLAUDE.md](CLAUDE.md): permanent engineering rules and conventions
- [docs/requirements.md](docs/requirements.md): product requirements, users, data kinds, module catalogue
- [docs/architecture.md](docs/architecture.md): architecture diagram, stack, topic config, provenance record,
  database, security
- [docs/data-sources.md](docs/data-sources.md): verified access terms for each data provider
- [docs/ai-providers.md](docs/ai-providers.md): AI provider interface and evidence-based answering
- [docs/assistant.md](docs/assistant.md): the Gemini assistant: setup, model, tools, security, privacy
- [docs/geospatial.md](docs/geospatial.md): map layers, sources, licences, methods and limits
- [docs/roadmap.md](docs/roadmap.md): phases, gates, open questions
- [docs/decisions.md](docs/decisions.md): architecture decision log
- [docs/claude-code-environment.md](docs/claude-code-environment.md): Claude Code skills, plugins and connectors for this repo
