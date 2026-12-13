# Repository Governance Template

Standard `.github/` starter pack for new repositories and microservices:

- **Issue templates**: `ISSUE_TEMPLATE/bug_report.yml`, `feature_request.yml`, `config.yml`
- **Pull requests & ownership**: `pull_request_template.md`, `CODEOWNERS`
- **Automation & releases**: `dependabot.yml`, `labels.yml`, `labeler.yml`, `release.yml`
- **Community & security docs**: `SECURITY.md`, `CONTRIBUTING.md`
- **Starter workflows**: `workflows/ci.yml`, `workflows/labels.yml` (pinned to `@v1`)

Run `npx github:RaghavOG/github-workflows-templates` in any repository to install these automatically, or copy `.github/` manually and update `CODEOWNERS` + `REPO_NAME`.
