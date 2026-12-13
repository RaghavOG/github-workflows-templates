#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

const TEMPLATE_REPO = "RaghavOG/github-workflows-templates";
const DEFAULT_REF = "v1";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const REPO_TEMPLATE_GITHUB = path.join(ROOT_DIR, "repo-template", ".github");

function printHelp() {
  console.log(`
gh-templates — Scaffold GitHub Actions caller workflows & .github governance files

Usage:
  npx @raghavog/gh-templates [options]
  npx github:${TEMPLATE_REPO} [options]

Options:
  --dir <path>         Target repository directory (default: current directory)
  --yes, -y            Accept auto-detected defaults without prompting
  --with <list>        Comma-separated workflows:
                       ci,docker,pages,labels,pr-checks,security,e2e,helm,
                       release-changesets,release-please,stale
  --governance <mode>  Governance pack: all, minimal, or none (default: all)
  --owner <@handle>    CODEOWNERS handle (default: inferred or @RaghavOG)
  --ref <git-ref>      Template version/ref to pin (default: ${DEFAULT_REF})
  --force              Overwrite existing files
  --dry-run            Preview generated files without writing to disk
  --help, -h           Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    dir: process.cwd(),
    yes: false,
    with: null,
    governance: null,
    owner: null,
    ref: DEFAULT_REF,
    force: false,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--yes" || arg === "-y") opts.yes = true;
    else if (arg === "--force") opts.force = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--dir" && argv[i + 1]) opts.dir = path.resolve(argv[++i]);
    else if (arg === "--with" && argv[i + 1]) {
      opts.with = argv[++i]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === "--governance" && argv[i + 1]) opts.governance = argv[++i];
    else if (arg === "--owner" && argv[i + 1]) opts.owner = argv[++i];
    else if (arg === "--ref" && argv[i + 1]) opts.ref = argv[++i];
    else {
      throw new Error(`Unknown or incomplete option: ${arg}`);
    }
  }
  return opts;
}

function exists(targetDir, ...parts) {
  return fs.existsSync(path.join(targetDir, ...parts));
}

function readJsonSafe(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readTextSafe(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

function parseGitRemote(targetDir) {
  const cfg = readTextSafe(path.join(targetDir, ".git", "config"));
  const match = cfg.match(/github\.com[:/]([^/\s]+)\/([^\s/.]+)(?:\.git)?/i);
  if (!match) {
    return { owner: "RaghavOG", repo: path.basename(targetDir) || "my-repo" };
  }
  return { owner: match[1], repo: match[2] };
}

function detectDockerServices(targetDir) {
  const appsDir = path.join(targetDir, "apps");
  if (fs.existsSync(appsDir)) {
    const entries = fs.readdirSync(appsDir, { withFileTypes: true });
    const services = entries
      .filter((e) => e.isDirectory() && fs.existsSync(path.join(appsDir, e.name, "Dockerfile")))
      .map((e) => e.name);
    if (services.length > 0) {
      return { services, pattern: "apps/{service}/Dockerfile" };
    }
  }
  if (exists(targetDir, "Dockerfile")) {
    return { services: [path.basename(targetDir).toLowerCase()], pattern: "Dockerfile" };
  }
  return null;
}

function detectHelmChart(targetDir) {
  if (exists(targetDir, "Chart.yaml")) return ".";
  const chartsDir = path.join(targetDir, "charts");
  if (fs.existsSync(chartsDir)) {
    const entries = fs.readdirSync(chartsDir, { withFileTypes: true });
    const first = entries.find(
      (e) => e.isDirectory() && fs.existsSync(path.join(chartsDir, e.name, "Chart.yaml")),
    );
    if (first) return `./charts/${first.name}`;
  }
  return null;
}

/** Inspect target directory to infer stack, package manager, services, and defaults. */
function detectProject(targetDir) {
  const pkg = readJsonSafe(path.join(targetDir, "package.json"));
  const scripts = pkg?.scripts ?? {};
  const gitRemote = parseGitRemote(targetDir);

  let runtime = "unknown";
  let packageManager = "npm";
  if (pkg) {
    runtime = exists(targetDir, "turbo.json") ? "node-turbo" : "node";
    if (exists(targetDir, "pnpm-lock.yaml") || pkg.packageManager?.startsWith("pnpm")) {
      packageManager = "pnpm";
    } else if (exists(targetDir, "bun.lock") || exists(targetDir, "bun.lockb")) {
      packageManager = "bun";
    } else if (exists(targetDir, "yarn.lock")) {
      packageManager = "yarn";
    }
  } else if (exists(targetDir, "pyproject.toml") || exists(targetDir, "requirements.txt")) {
    runtime = "python";
    packageManager = exists(targetDir, "uv.lock") || exists(targetDir, "pyproject.toml") ? "uv" : "pip";
  } else if (exists(targetDir, "go.mod")) {
    runtime = "go";
    packageManager = "gomod";
  } else if (exists(targetDir, "pom.xml")) {
    runtime = "java";
    packageManager = "maven";
  } else if (exists(targetDir, "build.gradle") || exists(targetDir, "build.gradle.kts")) {
    runtime = "java";
    packageManager = "gradle";
  }

  const composeText =
    readTextSafe(path.join(targetDir, "docker-compose.yml")) ||
    readTextSafe(path.join(targetDir, "infra", "docker-compose.yml")) ||
    readTextSafe(path.join(targetDir, "compose.yml"));
  const hasPrisma =
    exists(targetDir, "prisma", "schema.prisma") ||
    exists(targetDir, "packages", "db", "prisma", "schema.prisma") ||
    Boolean(scripts["db:generate"]);

  const docker = detectDockerServices(targetDir);
  const helmChart = detectHelmChart(targetDir);
  const hasDocs = exists(targetDir, "apps", "docs");
  const hasPlaywright =
    exists(targetDir, "playwright.config.ts") ||
    exists(targetDir, "playwright.config.js") ||
    Boolean(scripts["test:e2e"]);
  const hasChangesets = exists(targetDir, ".changeset", "config.json");

  const defaultWorkflows = [];
  if (runtime !== "unknown") defaultWorkflows.push("ci");
  if (docker) defaultWorkflows.push("docker");
  if (hasDocs) defaultWorkflows.push("pages");
  if (hasPlaywright) defaultWorkflows.push("e2e");
  if (helmChart) defaultWorkflows.push("helm");
  if (hasChangesets) defaultWorkflows.push("release-changesets");
  defaultWorkflows.push("pr-checks", "labels");

  return {
    targetDir,
    repoOwner: gitRemote.owner,
    repoName: gitRemote.repo,
    runtime,
    packageManager,
    scripts,
    hasPrisma,
    withDbServices:
      hasPrisma || /postgres/i.test(composeText) || /redis/i.test(composeText),
    docker,
    helmChart,
    hasDocs,
    hasPlaywright,
    hasChangesets,
    defaultWorkflows,
  };
}

function renderCiWorkflow(info, config) {
  const ref = config.ref;
  if (info.runtime === "node-turbo") {
    const dbName = info.repoName.toLowerCase().replace(/[^a-z0-9_]/g, "_") || "app";
    const lines = [
      "name: CI",
      "",
      "on:",
      "  push:",
      "    branches: [main]",
      "  pull_request:",
      "",
      "permissions:",
      "  contents: read",
      "",
      "concurrency:",
      "  group: ci-${{ github.ref }}",
      "  cancel-in-progress: true",
      "",
      "jobs:",
      "  ci:",
      `    uses: ${TEMPLATE_REPO}/.github/workflows/ci-node-turbo.yml@${ref}`,
      "    with:",
      `      node-version: "${config.nodeVersion}"`,
    ];
    if (config.withServices) {
      lines.push(
        "      with-services: true",
        `      postgres-user: ${dbName}`,
        `      postgres-password: ${dbName}`,
        `      postgres-db: ${dbName}`,
        `      database-url: postgresql://${dbName}:${dbName}@localhost:5432/${dbName}?schema=public`,
        "      redis-url: redis://localhost:6379",
      );
    }
    if (info.scripts["check-env"]) lines.push("      env-check-command: pnpm check-env");
    if (info.scripts["db:generate"]) lines.push("      db-generate-command: pnpm db:generate");
    lines.push(
      `      build-command: ${info.scripts.build ? "pnpm turbo build" : '""'}`,
      `      lint-command: ${info.scripts.lint ? "pnpm turbo lint" : '""'}`,
      `      typecheck-command: ${info.scripts["check-types"] ? "pnpm turbo check-types" : '""'}`,
    );
    if (info.scripts["db:deploy"]) lines.push("      db-migrate-command: pnpm db:deploy");
    lines.push(`      test-command: ${info.scripts.test ? "pnpm test" : '""'}`);
    return `${lines.join("\n")}\n`;
  }

  if (info.runtime === "node") {
    const pm = info.packageManager;
    const run = pm === "npm" ? "npm run" : pm;
    return `name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    uses: ${TEMPLATE_REPO}/.github/workflows/ci-node.yml@${ref}
    with:
      package-manager: ${pm}
      node-version: "${config.nodeVersion}"
      lint-command: ${info.scripts.lint ? `${run} lint` : '""'}
      typecheck-command: ${info.scripts["check-types"] ? `${run} check-types` : '""'}
      build-command: ${info.scripts.build ? `${run} build` : '""'}
      test-command: ${info.scripts.test ? (pm === "npm" ? "npm test" : `${pm} test`) : '""'}
`;
  }

  if (info.runtime === "python") {
    return `name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    uses: ${TEMPLATE_REPO}/.github/workflows/ci-python.yml@${ref}
    with:
      python-versions: '["${config.pythonVersion}"]'
      package-manager: ${info.packageManager}
      lint-command: ruff check .
      test-command: pytest
`;
  }

  if (info.runtime === "go") {
    return `name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    uses: ${TEMPLATE_REPO}/.github/workflows/ci-go.yml@${ref}
    with:
      go-version: "${config.goVersion}"
      run-golangci-lint: true
      test-command: go test -race ./...
`;
  }

  if (info.runtime === "java") {
    return `name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    uses: ${TEMPLATE_REPO}/.github/workflows/ci-java.yml@${ref}
    with:
      java-version: "${config.javaVersion}"
      build-tool: ${info.packageManager}
`;
  }

  return null;
}

function buildWorkflowFiles(info, config) {
  const files = new Map();
  const ref = config.ref;
  const selected = new Set(config.workflows);

  if (selected.has("ci")) {
    const content = renderCiWorkflow(info, config);
    if (content) files.set(".github/workflows/ci.yml", content);
  }

  if (selected.has("docker")) {
    const services = config.dockerServices;
    const pattern = info.docker?.pattern ?? "Dockerfile";
    files.set(
      ".github/workflows/docker-publish.yml",
      `name: Multi-Arch Docker Publish

on:
  push:
    branches: [main]
    tags: ["v*.*.*"]
  workflow_dispatch:

permissions:
  contents: read
  packages: write

jobs:
  build-and-push:
    uses: ${TEMPLATE_REPO}/.github/workflows/docker-publish.yml@${ref}
    with:
      services: '${JSON.stringify(services)}'
      image-prefix: ${config.imagePrefix}
      dockerfile-pattern: ${pattern}
    secrets: inherit
`,
    );
  }

  if (selected.has("pages")) {
    files.set(
      ".github/workflows/deploy-pages.yml",
      `name: Deploy Documentation to GitHub Pages

on:
  push:
    branches: [main]
    paths:
      - "apps/docs/**"
      - ".github/workflows/deploy-pages.yml"
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  pages:
    uses: ${TEMPLATE_REPO}/.github/workflows/deploy-pages.yml@${ref}
    with:
      node-version: "${config.nodeVersion}"
      build-command: pnpm --filter docs build
      output-path: apps/docs/out
      base-path: ${config.basePath}
`,
    );
  }

  if (selected.has("labels")) {
    files.set(
      ".github/workflows/labels.yml",
      `name: Sync Labels

on:
  workflow_dispatch:
  push:
    branches: [main]
    paths:
      - ".github/labels.yml"

permissions:
  contents: read
  issues: write

jobs:
  sync:
    uses: ${TEMPLATE_REPO}/.github/workflows/sync-labels.yml@${ref}
`,
    );
  }

  if (selected.has("pr-checks")) {
    files.set(
      ".github/workflows/pr-checks.yml",
      `name: PR Quality Checks

on:
  pull_request:
    types: [opened, synchronize, reopened, edited]

permissions:
  contents: read
  pull-requests: write

jobs:
  checks:
    uses: ${TEMPLATE_REPO}/.github/workflows/pr-checks.yml@${ref}
    with:
      check-pr-title: true
      run-labeler: ${config.governance === "all"}
      run-dependency-review: true
`,
    );
  }

  if (selected.has("security")) {
    const langMap = {
      "node-turbo": "javascript-typescript",
      node: "javascript-typescript",
      python: "python",
      go: "go",
      java: "java-kotlin",
    };
    const codeqlLang = langMap[info.runtime] ?? "javascript-typescript";
    files.set(
      ".github/workflows/security.yml",
      `name: Security & CodeQL

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  schedule:
    - cron: "0 3 * * 1"

permissions:
  actions: read
  contents: read
  security-events: write

jobs:
  security:
    uses: ${TEMPLATE_REPO}/.github/workflows/security-ci.yml@${ref}
    with:
      run-codeql: true
      codeql-languages: ${codeqlLang}
      run-trivy: true
`,
    );
  }

  if (selected.has("e2e")) {
    const pm = info.packageManager === "pnpm" ? "pnpm" : "npm";
    files.set(
      ".github/workflows/e2e.yml",
      `name: E2E Tests (Playwright)

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  e2e:
    uses: ${TEMPLATE_REPO}/.github/workflows/e2e-playwright.yml@${ref}
    with:
      package-manager: ${pm}
      node-version: "${config.nodeVersion}"
      e2e-command: ${pm === "pnpm" ? "pnpm test:e2e" : "npx playwright test"}
`,
    );
  }

  if (selected.has("helm")) {
    const chart = info.helmChart ?? `./charts/${info.repoName}`;
    files.set(
      ".github/workflows/helm-deploy.yml",
      `name: Helm Deploy

on:
  workflow_dispatch:
    inputs:
      environment:
        description: Target deployment environment
        required: true
        type: choice
        options: [staging, production]

permissions:
  contents: read

jobs:
  deploy:
    uses: ${TEMPLATE_REPO}/.github/workflows/helm-deploy.yml@${ref}
    with:
      release-name: ${info.repoName.toLowerCase()}
      chart: ${chart}
      namespace: ${info.repoName.toLowerCase()}-\${{ inputs.environment }}
      environment: \${{ inputs.environment }}
    secrets:
      KUBECONFIG_BASE64: \${{ secrets.KUBECONFIG_BASE64 }}
`,
    );
  }

  if (selected.has("release-changesets")) {
    files.set(
      ".github/workflows/release.yml",
      `name: Release (Changesets)

on:
  push:
    branches: [main]

permissions:
  contents: write
  pull-requests: write

jobs:
  release:
    uses: ${TEMPLATE_REPO}/.github/workflows/release-changesets.yml@${ref}
    with:
      node-version: "${config.nodeVersion}"
    secrets: inherit
`,
    );
  }

  if (selected.has("release-please")) {
    const typeMap = { "node-turbo": "node", node: "node", python: "python", go: "go", java: "java" };
    files.set(
      ".github/workflows/release-please.yml",
      `name: Release Please

on:
  push:
    branches: [main]

permissions:
  contents: write
  pull-requests: write

jobs:
  release-please:
    uses: ${TEMPLATE_REPO}/.github/workflows/release-please.yml@${ref}
    with:
      release-type: ${typeMap[info.runtime] ?? "simple"}
`,
    );
  }

  if (selected.has("stale")) {
    files.set(
      ".github/workflows/stale.yml",
      `name: Stale Issues & PRs

on:
  schedule:
    - cron: "0 4 * * *"
  workflow_dispatch:

permissions:
  issues: write
  pull-requests: write

jobs:
  stale:
    uses: ${TEMPLATE_REPO}/.github/workflows/stale.yml@${ref}
`,
    );
  }

  return files;
}

function buildDependabotYml(info) {
  const ecoMap = {
    "node-turbo": "npm",
    node: "npm",
    python: "pip",
    go: "gomod",
    java: info.packageManager === "gradle" ? "gradle" : "maven",
  };
  const eco = ecoMap[info.runtime];
  const blocks = ["version: 2", "updates:"];
  if (eco) {
    blocks.push(
      `  - package-ecosystem: "${eco}"`,
      '    directory: "/"',
      "    schedule:",
      '      interval: "weekly"',
      "    open-pull-requests-limit: 10",
      "    labels:",
      '      - "dependencies"',
      "",
    );
  }
  blocks.push(
    '  - package-ecosystem: "github-actions"',
    '    directory: "/"',
    "    schedule:",
    '      interval: "weekly"',
    "    labels:",
    '      - "dependencies"',
    '      - "ci"',
    "",
  );
  return blocks.join("\n");
}

function buildGovernanceFiles(info, config) {
  const files = new Map();
  if (config.governance === "none") return files;

  const ownerHandle = config.owner.startsWith("@") ? config.owner : `@${config.owner}`;
  const replaceTokens = (txt) =>
    txt
      .replaceAll("@RaghavOG", ownerHandle)
      .replaceAll("RaghavOG/REPO_NAME", `${info.repoOwner}/${info.repoName}`);

  const minimalFiles = ["CODEOWNERS", "pull_request_template.md"];
  const allExtraFiles = [
    "ISSUE_TEMPLATE/bug_report.yml",
    "ISSUE_TEMPLATE/feature_request.yml",
    "ISSUE_TEMPLATE/config.yml",
    "labels.yml",
    "labeler.yml",
    "release.yml",
    "SECURITY.md",
    "CONTRIBUTING.md",
  ];

  const list = config.governance === "minimal" ? minimalFiles : [...minimalFiles, ...allExtraFiles];
  for (const rel of list) {
    const src = path.join(REPO_TEMPLATE_GITHUB, rel);
    if (fs.existsSync(src)) {
      files.set(`.github/${rel}`, replaceTokens(fs.readFileSync(src, "utf8")));
    }
  }
  files.set(".github/dependabot.yml", buildDependabotYml(info));
  return files;
}

async function promptConfig(info, opts) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log(`\nDetected repository: ${info.repoOwner}/${info.repoName}`);
    console.log(
      `Stack: ${info.runtime} (pkg: ${info.packageManager}` +
        `${info.docker ? `, docker: ${info.docker.services.join(",")}` : ""}` +
        `${info.hasDocs ? ", docs" : ""}` +
        `${info.hasPlaywright ? ", playwright" : ""})\n`,
    );

    const wfInput = await rl.question(
      `Workflows to add [${info.defaultWorkflows.join(",")}]: `,
    );
    const workflows = wfInput.trim()
      ? wfInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : info.defaultWorkflows;

    let nodeVersion = "22";
    let pythonVersion = "3.12";
    let goVersion = "1.23";
    let javaVersion = "21";
    let withServices = info.withDbServices;

    if (info.runtime === "node-turbo" || info.runtime === "node") {
      const nv = await rl.question("Node.js version [22]: ");
      if (nv.trim()) nodeVersion = nv.trim();
      if (info.runtime === "node-turbo" && workflows.includes("ci")) {
        const dbAns = await rl.question(
          `Enable Postgres & Redis services in CI? (${withServices ? "Y/n" : "y/N"}): `,
        );
        if (dbAns.trim()) withServices = /^y/i.test(dbAns.trim());
      }
    } else if (info.runtime === "python") {
      const pv = await rl.question("Python version [3.12]: ");
      if (pv.trim()) pythonVersion = pv.trim();
    } else if (info.runtime === "go") {
      const gv = await rl.question("Go version [1.23]: ");
      if (gv.trim()) goVersion = gv.trim();
    } else if (info.runtime === "java") {
      const jv = await rl.question("Java version [21]: ");
      if (jv.trim()) javaVersion = jv.trim();
    }

    let dockerServices = info.docker?.services ?? ["app"];
    let imagePrefix = info.repoName.toLowerCase();
    if (workflows.includes("docker")) {
      const svcAns = await rl.question(`Docker services [${dockerServices.join(",")}]: `);
      if (svcAns.trim()) {
        dockerServices = svcAns
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      const prefAns = await rl.question(`Docker image prefix [${imagePrefix}]: `);
      if (prefAns.trim()) imagePrefix = prefAns.trim();
    }

    let basePath = `/${info.repoName}`;
    if (workflows.includes("pages")) {
      const bpAns = await rl.question(`GitHub Pages BASE_PATH [${basePath}]: `);
      if (bpAns.trim()) basePath = bpAns.trim();
    }

    const govAns = await rl.question("Governance pack (all/minimal/none) [all]: ");
    const governance = ["all", "minimal", "none"].includes(govAns.trim())
      ? govAns.trim()
      : "all";

    let owner = opts.owner ?? `@${info.repoOwner}`;
    if (governance !== "none") {
      const ownAns = await rl.question(`CODEOWNERS handle [${owner}]: `);
      if (ownAns.trim()) owner = ownAns.trim();
    }

    return {
      ref: opts.ref,
      workflows,
      nodeVersion,
      pythonVersion,
      goVersion,
      javaVersion,
      withServices,
      dockerServices,
      imagePrefix,
      basePath,
      governance,
      owner,
    };
  } finally {
    rl.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const info = detectProject(opts.dir);
  const usePrompt = !opts.yes && !opts.with && process.stdin.isTTY && process.stdout.isTTY;

  const config = usePrompt
    ? await promptConfig(info, opts)
    : {
        ref: opts.ref,
        workflows: opts.with ?? info.defaultWorkflows,
        nodeVersion: "22",
        pythonVersion: "3.12",
        goVersion: "1.23",
        javaVersion: "21",
        withServices: info.withDbServices,
        dockerServices: info.docker?.services ?? ["app"],
        imagePrefix: info.repoName.toLowerCase(),
        basePath: `/${info.repoName}`,
        governance: opts.governance ?? "all",
        owner: opts.owner ?? `@${info.repoOwner}`,
      };

  const files = new Map([
    ...buildWorkflowFiles(info, config),
    ...buildGovernanceFiles(info, config),
  ]);

  if (files.size === 0) {
    console.log("No files selected for generation.");
    return;
  }

  let written = 0;
  let skipped = 0;
  for (const [relPath, content] of files) {
    const dest = path.join(opts.dir, relPath);
    if (fs.existsSync(dest) && !opts.force) {
      console.log(`skip (exists): ${relPath}`);
      skipped += 1;
      continue;
    }
    if (opts.dryRun) {
      console.log(`dry-run: ${relPath}`);
      written += 1;
      continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, "utf8");
    console.log(`write: ${relPath}`);
    written += 1;
  }

  console.log(
    `\nDone (${opts.dryRun ? "dry-run" : "applied"}): ${written} written, ${skipped} skipped.`,
  );
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
