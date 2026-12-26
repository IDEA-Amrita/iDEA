import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const tempDirs = [];

function createFixtureDist(manifest, assets) {
  const dir = mkdtempSync(join(tmpdir(), "idea-bundle-test-"));
  tempDirs.push(dir);
  mkdirSync(join(dir, ".vite"), { recursive: true });
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(
    join(dir, ".vite", "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
  for (const [name, content] of Object.entries(assets)) {
    writeFileSync(join(dir, "assets", name), content);
  }
  return dir;
}

function runCheckBundle(distDir) {
  try {
    const stdout = execFileSync(
      process.execPath,
      ["scripts/check-bundle.js", distDir],
      { encoding: "utf8", stdio: "pipe" },
    );
    return { status: 0, stdout, stderr: "" };
  } catch (error) {
    return {
      status: error.status ?? 1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    };
  }
}

describe("scripts/check-bundle.js", () => {
  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it("passes when only public chunks exist within budget", () => {
    const distDir = createFixtureDist(
      {
        "index.html": {
          file: "assets/index.js",
          src: "index.html",
          isEntry: true,
          css: ["assets/index.css"],
        },
      },
      {
        "index.js": "console.log('public');",
        "index.css": "body { color: #000; }",
      },
    );

    const result = runCheckBundle(distDir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Public Initial JavaScript:");
    expect(result.stdout).toContain("Admin JavaScript: 0.00 kB");
    expect(result.stdout).toContain("(no admin chunks emitted)");
  });

  it("separates lazy-loaded admin chunks from public totals", () => {
    const distDir = createFixtureDist(
      {
        "index.html": {
          file: "assets/index.js",
          src: "index.html",
          isEntry: true,
          css: ["assets/index.css"],
          dynamicImports: ["src/routes/admin/AdminLayout.tsx"],
        },
        "src/routes/admin/AdminLayout.tsx": {
          file: "assets/AdminLayout.js",
          src: "src/routes/admin/AdminLayout.tsx",
          isDynamicEntry: true,
          imports: ["index.html", "_admin-shared.js"],
          css: ["assets/AdminLayout.css"],
        },
        "_admin-shared.js": {
          file: "assets/admin-shared.js",
        },
      },
      {
        "index.js": "console.log('public');",
        "index.css": "body { color: #000; }",
        "AdminLayout.js": "console.log('admin');".repeat(100),
        "admin-shared.js": "export const adminHelper = 1;".repeat(50),
        "AdminLayout.css": ".admin { display: grid; }".repeat(50),
      },
    );

    const result = runCheckBundle(distDir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Public Total JavaScript: 0.02 kB");
    expect(result.stdout).not.toContain("(no admin chunks emitted)");
    expect(result.stdout).toMatch(/Admin JavaScript: [1-9]/);
  });

  it("fails if an admin module is statically imported in the initial public bundle", () => {
    const distDir = createFixtureDist(
      {
        "index.html": {
          file: "assets/index.js",
          src: "index.html",
          isEntry: true,
          imports: ["src/features/auth/AuthProvider.tsx"],
          css: ["assets/index.css"],
        },
        "src/features/auth/AuthProvider.tsx": {
          file: "assets/AuthProvider.js",
          src: "src/features/auth/AuthProvider.tsx",
        },
      },
      {
        "index.js": "console.log('public');",
        "index.css": "body { color: #000; }",
        "AuthProvider.js": "export const auth = {};",
      },
    );

    const result = runCheckBundle(distDir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "Admin code must be lazy-loaded and excluded from the initial public bundle",
    );
    expect(result.stderr).toContain("src/features/auth/AuthProvider.tsx");
  });

  it("fails when a budget limit is exceeded", () => {
    const distDir = createFixtureDist(
      {
        "index.html": {
          file: "assets/index.js",
          src: "index.html",
          isEntry: true,
          css: ["assets/index.css"],
        },
      },
      {
        "index.js": "x".repeat(400_000),
        "index.css": "body { color: #000; }",
      },
    );

    const result = runCheckBundle(distDir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "Public Initial JavaScript exceeds its budget",
    );
  });
});
