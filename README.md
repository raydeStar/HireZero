# HireZero

**[Try a private marketing draft · Google sign-in](https://app.hirezero.app)** · **[Build your own workspace on Windows](#build-and-run)**

![An owner reviewing a fictional marketing revision beside the unchecked authorization for one job](docs/images/approval-review.png)

*Source build, disposable local workspace. The owner asked Marketing to revise a volunteer invitation. The original draft and the requested change are visible together. Running the revision requires the owner’s authorization.*

## At a glance

- **What it does:** runs a company of AI employees (Developer, Marketing, Support, CEO) where every push, send, publish or spend waits for the owner's approval of the exact version reviewed.
- **Try it:** [app.hirezero.app](https://app.hirezero.app), hosted on Vultr. Sign in with Google and get a $0.50 allowance; nothing is posted, sent or bought.
- **Measured:** one real marketing job ran end to end on Vultr Serverless Inference for **$0.0043**, with its token budget reserved before the model call.
- **Run it locally (Windows + PowerShell 7 only for now):** build with the four commands under [Build and run](#build-and-run); `pwsh tools/Invoke-Checks.ps1 -Browser` runs every check in one command.
- **Design:** core, employees and integrations are separate layers, and each decision is an [ADR](docs/adr/).

## Overview

Scaffold a company out of AI employees. Each employee is a module you hire, onboard with approved company
knowledge, talk to privately, assign work and review. Departments can hold several employees of the same kind
without sharing private history. A CEO employee proposes plans and chairs board meetings; you stay the owner.

- **You stay in charge.** Anything consequential (push, merge, send, publish, spend) waits for your explicit
  approval, bound to the exact version you reviewed. Uncertain outcomes are never replayed automatically.
- **Bounded by design.** Model calls run through single-use grants with token budgets reserved up front; usage that
  cannot be confirmed keeps its reservation held until you reconcile it.
- **Modular.** Employees (`src/HireZero.Roles.*`) reach the outside world only through integrations
  (`src/HireZero.Integrations.*`); the core knows nothing about any particular role. Adding an employee is a new
  project with one manifest ([how-to](docs/ADDING_AN_EMPLOYEE.md)).

Today's employees are **Developer** (GitHub PR review and fixes), **Marketing** (briefs, drafts, analytics, A/B tests,
approved ad changes, email and pipeline reviews), **Support** (customer replies, triage and help articles from redacted messages) and **CEO**
(plans and meetings). Where this is going is in the [roadmap](docs/ROADMAP.md).

> Status: development. Automatic model execution is off by default; the company workspace offers explicitly
> approved one-turn replies and drafts through a pinned runtime. See the [latest report](docs/history/PHASE3_IDENTITY_REPORT.md).

## Try it on Vultr: [app.hirezero.app](https://app.hirezero.app)

Sign in with Google and create your own company, with a free allowance of $0.50. Tell it what your business
does and one goal. A Marketing employee writes a private draft once you approve the exact job and its spend limit.
Nothing is posted, sent or bought. Every model call goes to Vultr Serverless Inference. The app runs on one Vultr
Cloud Compute VM. [Submission](docs/agent-rush/submission.md) · [Deployment record](docs/history/2026-11-05-hosted-on-vultr.md)

### What existed before Agent Rush, and what was built November 3–8, 2026

The HireZero app existed before the event. That includes its employees, approvals bound to the exact version
reviewed, budgets reserved before every model call, uncertain outcomes held for reconciliation, members, sign-in and
companies per data root. The [last commit before the event](https://github.com/raydeStar/HireZero/commit/9f171b2) is
dated November 1.

[Everything since](https://github.com/raydeStar/HireZero/compare/9f171b2...main) is Agent Rush work:

- **Vultr as the only model provider:** a `vultr` vendor and a Vultr-only setting that routes every model purpose to
  `deepseek-v4.1-flash-1017` and refuses every other provider at startup.
  [ADR 0179](docs/adr/0179-hosted-hirezero-on-vultr.md)
- **Open sign-up with spending caps:** one company per verified Google account, a lifetime allowance per company and a
  daily cap across the install. Both are checked against the worst case before anything is sent.
  [ADR 0181](docs/adr/0181-open-signup-and-durable-spend-caps.md)
- **Deployment:** the app runs behind nginx with TLS on a Vultr VM. Secrets load as systemd credentials. One real
  marketing job ran end to end on Vultr for $0.0043.
- **A public, scrubbed history:** the code you are reading. [ADR 0180](docs/adr/0180-public-copy-not-a-flipped-repo.md)

The same week also produced a separate demo of HireZero's existing gVisor browser runtime, with Vultr drafting the
steps and the owner approving them. It lives in [hirezero-engine](https://github.com/raydeStar/hirezero-engine) and
runs at [rush.hirezero.app](https://rush.hirezero.app).

## Requirements

- Windows with PowerShell 7 (the launchers are Windows-only for now).
- .NET SDK 10 (any 10.0 feature band) and Node.js 22+ with npm.
- Optional, for live model replies and coding: the pinned Codex runtime and your own dedicated sign-in folder. No
  credentials or runtimes ship with this repo.
- At least 10 GiB free disk space before building.

## Build and run

```powershell
npm ci --prefix web --ignore-scripts
npm run build --prefix web
dotnet build HireZero.slnx
$companyData = Join-Path $env:LOCALAPPDATA 'HireZero-FirstCompany'
./tools/Start-CompanyLocal.ps1 -DataRoot $companyData
```

Open <http://127.0.0.1:5065/> to see the company workspace. Use a new data directory for your first company. The company workspace is the only startup profile: it needs explicit local owner mode
and a data root, and refuses an existing legacy database. While `HIREZERO_EXECUTION_HOLD=1` is set it refuses to
start, so nothing resumes until you clear the hold. Stop it with Ctrl+C.

To preview another build beside an existing workspace, use a separate data root and set `HIREZERO_LISTEN` to
another loopback address such as `http://127.0.0.1:5066`. Local mode still refuses non-loopback addresses. Each
workspace needs its own port and data root; changing the port does not update an existing installation.

To keep running a company while you develop (a running host locks the build output), publish an install outside the
checkout and run it from there. `-Stop` stops a host already running from that install; the data root is never touched.

```powershell
./tools/Update-CompanyLocal.ps1 -Target <install directory> -Stop
<install directory>/tools/Start-CompanyLocal.ps1 -DataRoot <data root>
```

Back it up and keep it running (docs/adr/0044-local-company-backups.md): `Backup-CompanyLocal.ps1` takes a
consistent backup while the company runs, and `Register-CompanyLocalTasks.ps1` adds per-user scheduled tasks that
start the company at sign-in and back it up nightly, keeping the newest 14.

```powershell
<install directory>/tools/Backup-CompanyLocal.ps1 -DataRoot <data root> -Destination <backup directory>
<install directory>/tools/Register-CompanyLocalTasks.ps1 -DataRoot <data root> -BackupTo <backup directory>
```

Assistants on this computer (Claude Code, Codex) can see what is connected and ask you to connect something through
HireZero's local MCP endpoint (docs/adr/0048-assistant-connect-requests.md). They never send or receive keys; at most
they name the environment variable that holds one, and you decide on the card.

```powershell
claude mcp add --transport http hirezero http://127.0.0.1:5065/mcp
```

### Hosted mode

For real clients, run the host behind HTTPS with members signing in through any OIDC provider
([ADR 0020](docs/adr/0020-members-roles-and-sign-in.md)). Start with `--company-hosted` and set:

| Variable | Meaning |
| --- | --- |
| `HIREZERO_OWNER_LOGIN` | The first owner's email; their first verified sign-in makes them the owner |
| `HIREZERO_PUBLIC_URL` | The public `https://` origin members open |
| `HIREZERO_LISTEN` | The listener, for example `https://0.0.0.0:443` or `http://127.0.0.1:8080` |
| `HIREZERO_TLS_CERTIFICATE` / `_PASSWORD` | A certificate file when the host serves HTTPS itself |
| `HIREZERO_TRUSTED_PROXY` | The reverse proxy's IP when TLS ends there; only its forwarded headers are believed |
| `HIREZERO_OIDC_AUTHORITY` / `HIREZERO_OIDC_CLIENT_ID` | Your provider and the app you registered (code flow with PKCE, redirect `<public url>/signin-oidc`) |
| `HIREZERO_OIDC_CLIENT_SECRET` | Only for a confidential client; never in a file |

Owners invite members by email as owner, approver or viewer; a viewer only reads.

### Database

Company data lives in `workspace.sqlite` in the data root. A hosted install can keep it in PostgreSQL instead, by
setting `HIREZERO_DATABASE` to an Npgsql connection string
([ADR 0025](docs/adr/0025-one-schema-two-databases.md)). The audit key and other per-machine files stay in the data
root either way. The PostgreSQL checks run only when `HIREZERO_TEST_POSTGRES` names a disposable server; each test
uses its own schema and drops it afterwards.

### Container and releases

`Dockerfile` builds hosted mode on base images pinned by digest: it runs as a non-root user and listens on port
8080 behind your HTTPS proxy (set `HIREZERO_TRUSTED_PROXY` to its address), with data in `/data`. Releases come
from `pwsh tools/Build-Release.ps1 -Version X.Y.Z -SigningKey <key outside the repo> [-Image]`. Each release is:
- a portable zip (the host, both launchers, README and license), which runs on any OS with the .NET 10 runtime;
- a CycloneDX SBOM;
- `SHA256SUMS`, with an ECDSA P-256 signature.

Verify a release with `pwsh tools/Test-Release.ps1`, or with `sha256sum` and `openssl`. On macOS and Linux, start
it with `sh tools/start-company-local.sh --data-root <dir>`. `tools/Check-Advisories.ps1` lists dependency
advisories and fails on any without a decision in `docs/security/advisories.json`
([ADR 0026](docs/adr/0026-container-and-releases.md)).

### Marketing analytics

Marketing reads traffic and search performance from Google Analytics 4 and Search Console, or from fictional data
with `HIREZERO_SYNTHETIC_ANALYTICS=1`, and writes KPI digests from the evidence you approve.
[docs/ANALYTICS.md](docs/ANALYTICS.md) shows how to connect Google step by step.

### Models

Locally, employees use the pinned Codex CLI (`--company-codex`). Elsewhere, set `HIREZERO_API_MODELS=1` and an
Anthropic, OpenAI or OpenRouter key, and point the routes at real models (for example
`HIREZERO_COMPANY_TEXT_MODEL=anthropic/<model>`), each with a price in `config/model-routes.json`. Every job still
runs only when you authorize it, and with an API model its allowance is a hard spending cap in US cents
([ADR 0036](docs/adr/0036-api-model-provider.md)).

### Settings

Settings are environment variables or keys in a JSON file named by `HIREZERO_SETTINGS_FILE`, with the same names.
Every value is checked at startup and all problems are listed together. [docs/SETTINGS.md](docs/SETTINGS.md) lists
every setting.

### Secrets

Every secret (OIDC client secret, database password, API keys, key-encryption and audit keys) can come from a
mounted file instead of an environment variable: set `NAME_FILE`, or use Docker secrets or systemd credentials.
Any vault can deliver them that way. [docs/SECRETS.md](docs/SECRETS.md) explains the whole design, with recipes
for Docker, Kubernetes, systemd and Vault/OpenBao.

### Telemetry

Traces and metrics (employee jobs, tool calls, model calls and tokens per company and employee) are exported over
OTLP only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set; the standard `OTEL_*` variables configure the exporter
([ADR 0024](docs/adr/0024-opentelemetry-traces-and-metrics.md)). Without it nothing leaves the machine.

### Pinned agent runtime

`runtime/codex/pin.json` pins the Codex runtime used for live replies and coding
([ADR 0014](docs/adr/0014-pinned-codex-runtime.md)). Start with `-Codex` (and `-Coding` for live coding runs),
naming the pinned executable, its reviewed identity and your dedicated sign-in folder. The host refuses a runtime
that does not match the pin ([ADR 0004](docs/adr/0004-pinned-agent-runtimes.md)). Complete any sign-in yourself in
the browser; never paste credentials into chat or copy auth files between machines.

### Model routes

Every model HireZero uses is chosen by purpose in `config/model-routes.json` (for example `company.text`). To use
different models for one data root, point `HIREZERO_MODEL_ROUTES` at your own JSON file with the routes you want
to change ([ADR 0008](docs/adr/0008-model-routes.md)). Changing a route changes spend: review it like code.

## Checks

The [context-first pilot protocol](docs/product/pilot-protocol.md) combines private session observations with
Progress exports. `node tools/pilot-report.mjs <private pilot.json>` reports customer and fictional evidence
separately without contacting services. Templates are empty; local checks do not claim customer validation.

All checks are synthetic: no live model, GitHub or GPU calls.

```powershell
dotnet test --solution HireZero.slnx                       # all .NET tests (xUnit v3 on Microsoft.Testing.Platform)
dotnet test --project tests/HireZero.Core.Tests            # one project
dotnet csharpier check .                                   # C# formatting (dotnet tool restore once)
npm run typecheck --prefix web
npm run format:check --prefix web
node --test tests/*.test.mjs                               # frontend unit tests
node tests/marketing-draft-checks.test.mjs                  # local starter-plan counts and feedback limits
node tests/company-browser-smoke.mjs                       # headless Chrome smoke tests (build first)
pwsh tests/company-launcher.test.ps1                       # launcher test (mocked process)
sh tests/company-launcher.test.sh                          # POSIX launcher test (fake dotnet)
pwsh tests/release.test.ps1                                # SBOM, checksums and signatures
pwsh tools/Invoke-Checks.ps1 -Browser                      # all of the above in one run (any CI runner)
```

Use the smallest set that covers a change. Apply formatting with `dotnet csharpier format .` and
`npm run format --prefix web`.

## Repository layout

| Path | Contents |
| --- | --- |
| `src/HireZero.Core` | Company, conversations, tasks, approvals, budgets, storage |
| `src/HireZero.Roles.*` | Employees: Developer, Marketing, Support, CEO |
| `src/HireZero.Tools.*` | Tool contracts shared by roles and integrations |
| `src/HireZero.Integrations.*` | External systems: Git and GitHub CLI, npm, model runtimes, Microsoft 365, Azure DevOps |
| `src/HireZero.Host` | The company workspace's composition root |
| `web/` | React frontend (`company/` workspace, `roles/` employee panels, `lib/` shared client) |
| `runtime/` | Pinned external agent runtimes |
| `config/` | Model route catalog |
| `tests/` | xUnit projects, Node and browser smoke tests, fixtures |
| `tools/` | The company launcher and setup helpers |
| `docs/` | [Roadmap](docs/ROADMAP.md), [architecture](docs/ARCHITECTURE.md), [decisions](docs/adr/), [history](docs/history/) |

## Contributing

Read [AGENTS.md](AGENTS.md) first. Never commit credentials, private or employer data; fixtures are fictional.
Publication history and the original secret-scan review are in [docs/history](docs/history/).

## License

MIT. See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).

[From Emberworks](https://github.com/raydeStar)
