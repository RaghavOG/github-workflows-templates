# Pulsefy Caller Workflows Example

This folder shows how [Pulsefy](https://github.com/RaghavOG/Pulsefy) can replace its standalone `.github/workflows/` files with thin caller workflows backed by `RaghavOG/github-workflows-templates@v1`.

| Workflow | Replaces | Reusable Template |
| --- | --- | --- |
| [`ci.yml`](.github/workflows/ci.yml) | Postgres + Redis + Turborepo CI | [`ci-node-turbo.yml`](../../.github/workflows/ci-node-turbo.yml) |
| [`docker-publish.yml`](.github/workflows/docker-publish.yml) | 4-service multi-arch GHCR/Docker Hub build | [`docker-publish.yml`](../../.github/workflows/docker-publish.yml) |
| [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) | Next.js static docs export to Pages | [`deploy-pages.yml`](../../.github/workflows/deploy-pages.yml) |
| [`labels.yml`](.github/workflows/labels.yml) | Declarative `.github/labels.yml` sync | [`sync-labels.yml`](../../.github/workflows/sync-labels.yml) |
