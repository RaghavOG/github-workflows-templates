import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(REPO_ROOT, "bin", "init.mjs");

function runCli(args, cwd = REPO_ROOT) {
  return execFileSync(process.execPath, [CLI_PATH, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-tpl-cli-test-"));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function assertFilesExist(baseDir, relPaths) {
  for (const rel of relPaths) {
    const full = path.join(baseDir, rel);
    assert.ok(fs.existsSync(full), `Expected file to exist: ${rel}`);
    const content = fs.readFileSync(full, "utf8");
    assert.ok(content.trim().length > 0, `Expected non-empty file: ${rel}`);
  }
}

test("--help prints usage and options", () => {
  const out = runCli(["--help"]);
  assert.match(out, /gh-templates/);
  assert.match(out, /--dry-run/);
  assert.match(out, /--governance/);
});

test("--dry-run does not create any files on disk", () => {
  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, "go.mod"), "module example.com/demo\n");
    const out = runCli(["--dir", dir, "--yes", "--dry-run"]);
    assert.match(out, /dry-run: \.github\/workflows\/ci\.yml/);
    assert.equal(fs.existsSync(path.join(dir, ".github")), false);
  });
});

test("node-turbo stack with prisma, docker, docs, playwright, and changesets generates all expected files", () => {
  withTempDir((dir) => {
    fs.mkdirSync(path.join(dir, "apps", "api"), { recursive: true });
    fs.mkdirSync(path.join(dir, "apps", "web"), { recursive: true });
    fs.mkdirSync(path.join(dir, "apps", "docs"), { recursive: true });
    fs.mkdirSync(path.join(dir, ".changeset"), { recursive: true });
    fs.mkdirSync(path.join(dir, ".git"), { recursive: true });

    fs.writeFileSync(
      path.join(dir, ".git", "config"),
      '[remote "origin"]\n\turl = https://github.com/AcmeOrg/my-service.git\n',
    );
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "my-service",
        scripts: {
          build: "turbo run build",
          lint: "turbo run lint",
          "check-types": "turbo run check-types",
          test: "vitest run",
          "check-env": "node scripts/check-env.mjs",
          "db:generate": "prisma generate",
          "db:deploy": "prisma migrate deploy",
          "test:e2e": "playwright test",
        },
      }),
    );
    fs.writeFileSync(path.join(dir, "pnpm-lock.yaml"), "");
    fs.writeFileSync(path.join(dir, "turbo.json"), "{}");
    fs.writeFileSync(path.join(dir, "apps", "api", "Dockerfile"), "FROM node:22\n");
    fs.writeFileSync(path.join(dir, "apps", "web", "Dockerfile"), "FROM node:22\n");
    fs.writeFileSync(path.join(dir, ".changeset", "config.json"), "{}");

    runCli(["--dir", dir, "--yes"]);

    assertFilesExist(dir, [
      ".github/workflows/ci.yml",
      ".github/workflows/docker-publish.yml",
      ".github/workflows/deploy-pages.yml",
      ".github/workflows/labels.yml",
      ".github/workflows/pr-checks.yml",
      ".github/workflows/e2e.yml",
      ".github/workflows/release.yml",
      ".github/CODEOWNERS",
      ".github/pull_request_template.md",
      ".github/ISSUE_TEMPLATE/bug_report.yml",
      ".github/ISSUE_TEMPLATE/feature_request.yml",
      ".github/ISSUE_TEMPLATE/config.yml",
      ".github/labels.yml",
      ".github/labeler.yml",
      ".github/release.yml",
      ".github/SECURITY.md",
      ".github/CONTRIBUTING.md",
      ".github/dependabot.yml",
    ]);

    const ci = fs.readFileSync(path.join(dir, ".github/workflows/ci.yml"), "utf8");
    assert.match(ci, /ci-node-turbo\.yml@v1/);
    assert.match(ci, /with-services: true/);
    assert.match(ci, /env-check-command: pnpm check-env/);
    assert.match(ci, /db-generate-command: pnpm db:generate/);
    assert.match(ci, /db-migrate-command: pnpm db:deploy/);

    const docker = fs.readFileSync(path.join(dir, ".github/workflows/docker-publish.yml"), "utf8");
    assert.match(docker, /services: '\["api","web"\]'/);
    assert.match(docker, /dockerfile-pattern: apps\/\{service\}\/Dockerfile/);

    const codeowners = fs.readFileSync(path.join(dir, ".github/CODEOWNERS"), "utf8");
    assert.match(codeowners, /\* @AcmeOrg/);

    const issueCfg = fs.readFileSync(path.join(dir, ".github/ISSUE_TEMPLATE/config.yml"), "utf8");
    assert.match(issueCfg, /AcmeOrg\/my-service\/security\/advisories\/new/);
  });
});

test("strips UTF-8 BOM from package.json and handles npm, yarn, and bun", () => {
  for (const [pm, lockfile] of [
    ["npm", "package-lock.json"],
    ["yarn", "yarn.lock"],
    ["bun", "bun.lock"],
  ]) {
    withTempDir((dir) => {
      const jsonWithBom = `\uFEFF${JSON.stringify({
        name: `app-${pm}`,
        scripts: { lint: "eslint .", build: "tsc", test: "node --test" },
      })}`;
      fs.writeFileSync(path.join(dir, "package.json"), jsonWithBom, "utf8");
      fs.writeFileSync(path.join(dir, lockfile), "");

      runCli(["--dir", dir, "--yes"]);

      const ci = fs.readFileSync(path.join(dir, ".github/workflows/ci.yml"), "utf8");
      assert.match(ci, /ci-node\.yml@v1/);
      assert.match(ci, new RegExp(`package-manager: ${pm}`));
    });
  }
});

test("python (uv & pip), go, and java (maven & gradle) stacks generate right CI and dependabot configs", () => {
  // Python uv
  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, "pyproject.toml"), '[project]\nname = "py-api"\n');
    fs.writeFileSync(path.join(dir, "uv.lock"), "");
    runCli(["--dir", dir, "--yes", "--with", "ci,security,release-please"]);

    assertFilesExist(dir, [
      ".github/workflows/ci.yml",
      ".github/workflows/security.yml",
      ".github/workflows/release-please.yml",
      ".github/dependabot.yml",
    ]);
    const ci = fs.readFileSync(path.join(dir, ".github/workflows/ci.yml"), "utf8");
    assert.match(ci, /ci-python\.yml@v1/);
    assert.match(ci, /package-manager: uv/);
    const sec = fs.readFileSync(path.join(dir, ".github/workflows/security.yml"), "utf8");
    assert.match(sec, /codeql-languages: python/);
    const dep = fs.readFileSync(path.join(dir, ".github/dependabot.yml"), "utf8");
    assert.match(dep, /package-ecosystem: "pip"/);
  });

  // Go + Helm + Stale with minimal governance
  withTempDir((dir) => {
    fs.mkdirSync(path.join(dir, "charts", "svc"), { recursive: true });
    fs.writeFileSync(path.join(dir, "go.mod"), "module example.com/svc\n");
    fs.writeFileSync(path.join(dir, "charts", "svc", "Chart.yaml"), "apiVersion: v2\nname: svc\n");
    runCli(["--dir", dir, "--yes", "--with", "ci,helm,stale", "--governance", "minimal", "--owner", "@team-go"]);

    assertFilesExist(dir, [
      ".github/workflows/ci.yml",
      ".github/workflows/helm-deploy.yml",
      ".github/workflows/stale.yml",
      ".github/CODEOWNERS",
      ".github/pull_request_template.md",
      ".github/dependabot.yml",
    ]);
    assert.equal(fs.existsSync(path.join(dir, ".github/ISSUE_TEMPLATE")), false);
    assert.match(fs.readFileSync(path.join(dir, ".github/CODEOWNERS"), "utf8"), /\* @team-go/);
    assert.match(fs.readFileSync(path.join(dir, ".github/dependabot.yml"), "utf8"), /package-ecosystem: "gomod"/);
  });

  // Java Gradle
  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, "build.gradle.kts"), "");
    runCli(["--dir", dir, "--yes", "--governance", "none"]);

    assertFilesExist(dir, [".github/workflows/ci.yml"]);
    assert.equal(fs.existsSync(path.join(dir, ".github/CODEOWNERS")), false);
    const ci = fs.readFileSync(path.join(dir, ".github/workflows/ci.yml"), "utf8");
    assert.match(ci, /ci-java\.yml@v1/);
    assert.match(ci, /build-tool: gradle/);
  });
});

test("skips existing files unless --force is passed", () => {
  withTempDir((dir) => {
    fs.mkdirSync(path.join(dir, ".github", "workflows"), { recursive: true });
    fs.writeFileSync(path.join(dir, "go.mod"), "module example.com/keep\n");
    fs.writeFileSync(path.join(dir, ".github", "workflows", "ci.yml"), "# custom ci\n");

    const skipOut = runCli(["--dir", dir, "--yes", "--with", "ci", "--governance", "none"]);
    assert.match(skipOut, /skip \(exists\): \.github\/workflows\/ci\.yml/);
    assert.equal(fs.readFileSync(path.join(dir, ".github", "workflows", "ci.yml"), "utf8"), "# custom ci\n");

    const forceOut = runCli(["--dir", dir, "--yes", "--with", "ci", "--governance", "none", "--force"]);
    assert.match(forceOut, /write: \.github\/workflows\/ci\.yml/);
    assert.match(fs.readFileSync(path.join(dir, ".github", "workflows", "ci.yml"), "utf8"), /ci-go\.yml@v1/);
  });
});
