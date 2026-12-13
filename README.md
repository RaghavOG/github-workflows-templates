# GitHub Workflows & CI/CD Templates

[![Validate Templates & Workflows](https://github.com/RaghavOG/github-workflows-templates/actions/workflows/validate-templates.yml/badge.svg)](https://github.com/RaghavOG/github-workflows-templates/actions/workflows/validate-templates.yml)
[![Test CLI Across Terminals & OS](https://github.com/RaghavOG/github-workflows-templates/actions/workflows/test-cli.yml/badge.svg)](https://github.com/RaghavOG/github-workflows-templates/actions/workflows/test-cli.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Centralized, reusable GitHub Actions workflows, composite actions, starter workflow templates, repository governance packs, and a zero-dependency `npx` initializer — extracted and generalized from [Pulsefy](https://github.com/RaghavOG/Pulsefy).

---

## Quick Start (`npx` CLI)

Run inside any repository to auto-detect its stack (`Node`/`pnpm`/`npm`/`yarn`/`bun`/Turborepo, `Python`, `Go`, `Java`, Dockerfiles, Docs, Playwright, Helm, Changesets) and generate tailored `@v1` caller workflows + `.github/` governance files:

```bash
# Interactive wizard
npx github:RaghavOG/github-workflows-templates

# Accept auto-detected defaults non-interactively
npx github:RaghavOG/github-workflows-templates --yes

# Preview without writing files
npx github:RaghavOG/github-workflows-templates --yes --dry-run

# Pick specific workflows and minimal governance
npx github:RaghavOG/github-workflows-templates --with ci,pr-checks,security --governance minimal
```

CLI flags: `--dir <path>`, `--yes`, `--with <list>`, `--governance <all|minimal|none>`, `--owner <@handle>`, `--ref <v1>`, `--force`, `--dry-run`.

---

## Architecture Overview

| Layer | Location | Purpose | How Repositories Consume It |
| --- | --- | --- | --- |
| **CLI Initializer** | [`bin/init.mjs`](bin/init.mjs) | Zero-dependency stack detector & interactive scaffolder | `npx github:RaghavOG/github-workflows-templates` |
| **Reusable Workflows** | [`.github/workflows/`](.github/workflows/) | Centralized end-to-end CI/CD pipelines (`on: workflow_call`) | `jobs.<id>.uses: RaghavOG/github-workflows-templates/.github/workflows/<file>.yml@v1` |
| **Composite Actions** | [`actions/`](actions/) | Shared building blocks (`using: composite`) used inside workflows | `steps[].uses: RaghavOG/github-workflows-templates/actions/<name>@v1` |
| **Workflow Templates** | [`workflow-templates/`](workflow-templates/) | Thin caller starter workflows + GitHub `.properties.json` metadata | Copy into `.github/workflows/` or host in `<ORG>/.github/workflow-templates/` |
| **Repository Templates** | [`repo-template/`](repo-template/) | Standardized `.github/` governance pack (issues, PRs, CODEOWNERS, Dependabot, labels, labeler, release notes, security, contributing) | Installed via CLI or copied into new repos |
| **Pulsefy Examples** | [`examples/pulsefy/`](examples/pulsefy/) | Reference conversion of Pulsefy's workflows into thin template callers | Reference migration |

---

## 1. Reusable Workflows (`.github/workflows/`)

### Runtime & Build CI
| Workflow | Stack / Purpose |
| --- | --- |
| [`ci-node-turbo.yml`](.github/workflows/ci-node-turbo.yml) | Node.js + `pnpm` + Turborepo CI with optional Postgres 16 & Redis 7 service containers |
| [`ci-node.yml`](.github/workflows/ci-node.yml) | General Node.js CI supporting `npm`, `pnpm`, `yarn`, or `bun` |
| [`ci-python.yml`](.github/workflows/ci-python.yml) | Python CI (`uv` or `pip`) with matrix versions, Ruff lint, typecheck, and `pytest` |
| [`ci-go.yml`](.github/workflows/ci-go.yml) | Go CI with `go vet`, `golangci-lint`, build, and `go test -race ./...` |
| [`ci-java.yml`](.github/workflows/ci-java.yml) | Java CI (`temurin` JDK) with Maven (`mvnw`/`mvn`) or Gradle caching & verification |
| [`e2e-playwright.yml`](.github/workflows/e2e-playwright.yml) | Playwright E2E runner with browser install & HTML report artifact upload |

### PR Quality, Security & Automation
| Workflow | Purpose |
| --- | --- |
| [`pr-checks.yml`](.github/workflows/pr-checks.yml) | Conventional Commit PR title check, `.github/labeler.yml` path auto-labeling, and Dependency Review |
| [`security-ci.yml`](.github/workflows/security-ci.yml) | GitHub CodeQL SAST analysis + Trivy filesystem vulnerability & secret scanning |
| [`sync-labels.yml`](.github/workflows/sync-labels.yml) | Declarative label sync from `.github/labels.yml` |
| [`stale.yml`](.github/workflows/stale.yml) | Automated stale issue and PR cleanup with exempt labels |

### Packaging, Release & Deployment
| Workflow | Purpose |
| --- | --- |
| [`docker-publish.yml`](.github/workflows/docker-publish.yml) | Multi-arch (`linux/amd64`, `linux/arm64`) matrix Docker build & push to GHCR + optional Docker Hub |
| [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) | Static export build & GitHub Pages deployment |
| [`helm-deploy.yml`](.github/workflows/helm-deploy.yml) | Atomic `helm upgrade --install` deployment to Kubernetes |
| [`release-changesets.yml`](.github/workflows/release-changesets.yml) | Automated Changesets version PRs & GitHub Releases |
| [`release-please.yml`](.github/workflows/release-please.yml) | Automated `release-please` semantic versioning & CHANGELOG PRs |

#### Example: Node + Turborepo CI with Postgres & Redis
```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  ci:
    uses: RaghavOG/github-workflows-templates/.github/workflows/ci-node-turbo.yml@v1
    with:
      node-version: "22"
      with-services: true
      postgres-user: pulsefy
      postgres-password: pulsefy
      postgres-db: pulsefy
      database-url: postgresql://pulsefy:pulsefy@localhost:5432/pulsefy?schema=public
      redis-url: redis://localhost:6379
      env-check-command: pnpm check-env
      db-generate-command: pnpm db:generate
      build-command: pnpm turbo build
      lint-command: pnpm turbo lint
      lint-continue-on-error: true
      typecheck-command: pnpm turbo check-types
      db-migrate-command: pnpm db:deploy
      test-command: pnpm test
```

---

## 2. Composite Actions (`actions/`)

Use composite actions when a repository needs custom job logic while reusing standard steps:

- **`actions/setup-pnpm-node`**: Installs `pnpm` + Node.js, caches pnpm store and `.turbo`, and runs `pnpm install --frozen-lockfile`.
- **`actions/docker-build-push`**: Sets up QEMU + Buildx, logs into GHCR / Docker Hub, sanitizes lowercase owner, extracts metadata tags, and builds/pushes with GHA + registry cache.
- **`actions/security-scan`**: Runs `pnpm`/`npm` audit and optional Trivy (`fs` or `image`) vulnerability scanning.
- **`actions/helm-deploy`**: Sets up Helm, writes a temporary kubeconfig from base64, and executes `helm upgrade --install`.
- **`actions/node-turbo-pipeline`**: Full Node/Turborepo CI step sequence shared by `ci-node-turbo.yml`.

```yaml
steps:
  - uses: actions/checkout@v4
  - uses: RaghavOG/github-workflows-templates/actions/setup-pnpm-node@v1
    with:
      node-version: "22"
  - uses: RaghavOG/github-workflows-templates/actions/security-scan@v1
    with:
      package-manager: pnpm
      audit-level: high
      run-trivy: "true"
```

---

## 3. Workflow & Repository Templates

- [`workflow-templates/`](workflow-templates/): Contains `.yml` + `.properties.json` pairs ready to copy into `.github/workflows/` on personal accounts or drop into `<ORG>/.github/workflow-templates/` for Organization-wide **Actions → New workflow** discovery.
- [`repo-template/.github/`](repo-template/.github/): Includes `ISSUE_TEMPLATE/`, `pull_request_template.md`, `CODEOWNERS`, `dependabot.yml`, `labels.yml`, `labeler.yml`, `release.yml`, `SECURITY.md`, `CONTRIBUTING.md`, and starter `workflows/`.

---

## Versioning & Releases

All reusable workflows, composite actions, and starter templates use moving major tag **`v1`** (currently `v1.1.0`).

- Downstream repositories should pin `@v1` (non-breaking updates) or an exact tag like `@v1.1.0` rather than `@main`.
- When releasing non-breaking improvements, tag the new version and move the floating `v1` tag:
  ```bash
  git tag -a v1.2.0 -m "Release v1.2.0"
  git tag -f v1
  git push origin main v1.2.0 v1 --force
  ```
- For breaking changes, bump to `v2` (`v2.0.0` + `v2`) and update internal `@v1` references in `.github/workflows/*.yml` and `actions/node-turbo-pipeline/action.yml` to `@v2`.
- If the repository is ever made **Private**, enable cross-repo access in **Settings → Actions → General → Access**.
