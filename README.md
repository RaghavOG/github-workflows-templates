# GitHub Workflows & CI/CD Templates

Centralized, reusable GitHub Actions workflows, composite actions, starter workflow templates, and repository governance templates — extracted and generalized from [Pulsefy](https://github.com/RaghavOG/Pulsefy).

---

## Architecture Overview

| Layer | Location | Purpose | How Repositories Consume It |
| --- | --- | --- | --- |
| **Reusable Workflows** | [`.github/workflows/`](.github/workflows/) | Centralized end-to-end CI/CD pipelines (`on: workflow_call`) | `jobs.<id>.uses: RaghavOG/github-workflows-templates/.github/workflows/<file>.yml@v1` |
| **Composite Actions** | [`actions/`](actions/) | Shared building blocks (`using: composite`) used inside workflows | `steps[].uses: RaghavOG/github-workflows-templates/actions/<name>@v1` |
| **Workflow Templates** | [`workflow-templates/`](workflow-templates/) | Thin caller starter workflows + GitHub `.properties.json` metadata | Copy into `.github/workflows/` or host in `<ORG>/.github/workflow-templates/` |
| **Repository Templates** | [`repo-template/`](repo-template/) | Standardized `.github/` governance pack (issues, PRs, CODEOWNERS, Dependabot, labels, release notes) | Copy into new repos or expose via a GitHub Template Repository |
| **Pulsefy Examples** | [`examples/pulsefy/`](examples/pulsefy/) | Reference conversion of Pulsefy's workflows into thin template callers | Reference migration |

---

## 1. Reusable Workflows (`.github/workflows/`)

Reusable workflows live directly under `.github/workflows/` (GitHub requires a flat directory here) and use `on: workflow_call`.

### `ci-node-turbo.yml`
Standard Node.js + `pnpm` + Turborepo CI pipeline with optional ephemeral PostgreSQL 16 and Redis 7 service containers.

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

### `docker-publish.yml`
Multi-architecture (`linux/amd64`, `linux/arm64`) matrix Docker build & push to GHCR and optionally Docker Hub, with GHA + registry layer caching.

```yaml
name: Multi-Arch Docker Publish
on:
  push:
    branches: [main]
    tags: ["v*.*.*"]
  workflow_dispatch:

permissions:
  contents: read
  packages: write

jobs:
  publish:
    uses: RaghavOG/github-workflows-templates/.github/workflows/docker-publish.yml@v1
    with:
      services: '["api","worker","web","status"]'
      image-prefix: pulsefy
      dockerfile-pattern: apps/{service}/Dockerfile
    secrets: inherit
```

- Single-service repository example: `services: '["my-app"]'`, `dockerfile-pattern: Dockerfile`.
- Optional secrets: `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` (if omitted, publishes only to `ghcr.io`).

### `deploy-pages.yml`
Builds a static export (e.g. Next.js docs) and deploys it to GitHub Pages.

```yaml
jobs:
  pages:
    uses: RaghavOG/github-workflows-templates/.github/workflows/deploy-pages.yml@v1
    with:
      prebuild-command: pnpm db:generate
      build-command: pnpm --filter docs build
      output-path: apps/docs/out
      base-path: /Pulsefy
```

### `sync-labels.yml`
Declaratively syncs repository labels from `.github/labels.yml` using `crazy-max/ghaction-github-labeler@v5`.

### `helm-deploy.yml`
Deploys a Helm chart atomically (`helm upgrade --install --atomic --wait`) to Kubernetes using `secrets.KUBECONFIG_BASE64`.

---

## 2. Composite Actions (`actions/`)

Use composite actions when a repository needs custom job logic while reusing standard steps:

- **`actions/setup-pnpm-node`**: Installs `pnpm` + Node.js, caches pnpm store and `.turbo`, and runs `pnpm install --frozen-lockfile`.
- **`actions/docker-build-push`**: Sets up QEMU + Buildx, logs into GHCR / Docker Hub, sanitizes lowercase owner, extracts metadata tags, and builds/pushes with GHA + registry cache.
- **`actions/security-scan`**: Runs `pnpm audit` / `npm audit` and optional Trivy (`fs` or `image`) vulnerability scanning.
- **`actions/helm-deploy`**: Sets up Helm, writes a temporary kubeconfig from base64, and executes `helm upgrade --install`.
- **`actions/node-turbo-pipeline`**: Full Node/Turborepo CI step sequence shared by `ci-node-turbo.yml`.

Example usage inside any workflow step:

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

## 3. Workflow Templates (`workflow-templates/`)

GitHub supports two ways to distribute starter workflows:

1. **GitHub Organization Gallery (Native UI)**:
   Create a repository named `<ORG>/.github` and copy the files from [`workflow-templates/`](workflow-templates/) into `.github/workflow-templates/` (or `workflow-templates/` at the root of `<ORG>/.github`). Every repo in that organization will automatically see them under **Actions -> New workflow**.
2. **Personal Account / Direct Copy**:
   GitHub's native "Actions -> New workflow" gallery is organization-only. On a personal account (`RaghavOG`), copy any `.yml` from `workflow-templates/` into your repository's `.github/workflows/` directory.

---

## 4. Repository Template & Governance Pack (`repo-template/`)

[`repo-template/.github/`](repo-template/.github/) standardizes repository hygiene based on Pulsefy:
- `ISSUE_TEMPLATE/bug_report.yml`, `feature_request.yml`, `config.yml`
- `pull_request_template.md`
- `CODEOWNERS`
- `dependabot.yml` (weekly `npm` + `github-actions` updates)
- `labels.yml` + `workflows/labels.yml`
- `release.yml` (auto-categorized GitHub Release notes)
- `workflows/ci.yml` (thin caller to `ci-node-turbo.yml`)

To turn this into a one-click **Template Repository** on GitHub:
1. Create a dedicated starter repository (or enable **Template repository** in **Settings -> General**).
2. Include `repo-template/.github/` at its `.github/` root along with your standard app skeleton (`package.json`, `turbo.json`, `Dockerfile`, etc.).

---

## Versioning & Releases

All reusable workflows, composite actions, and starter templates are versioned on **`v1`** (`v1.0.0` + moving major tag `v1`).

- Downstream repositories should pin `@v1` (stable major version) or `@v1.0.0` (exact release) rather than `@main`.
- When releasing non-breaking improvements, create a new patch/minor tag and move the floating `v1` tag:
  ```bash
  git tag -a v1.1.0 -m "Release v1.1.0"
  git tag -f v1
  git push origin main v1.1.0 v1 --force
  ```
- For breaking changes, bump to `v2` (`v2.0.0` + `v2`) and update internal `@v1` references in `.github/workflows/*.yml` and `actions/node-turbo-pipeline/action.yml` to `@v2`.
- If the repository is ever made **Private**, enable cross-repo access in **Settings → Actions → General → Access**.
