import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const ADMIN_ENTRY_PATTERNS = [
  /(^|\/)admin\//i,
  /(^|\/)Admin[^/]*\.(?:[cm]?[jt]sx?|css)$/,
  /^src\/features\/auth\//,
  /^src\/features\/forms\/builder\//,
  /^src\/features\/responses\//,
  /^src\/features\/files\//,
  /^src\/features\/dashboard\//,
  /^src\/features\/analytics\//,
  /^src\/features\/links\//,
];

function isAdminChunk(key, chunk) {
  const candidates = [key, chunk?.src].filter(Boolean);
  return candidates.some((candidate) =>
    ADMIN_ENTRY_PATTERNS.some((pattern) => pattern.test(candidate)),
  );
}

function collectGraph(manifest, startKeys, { followDynamic, skipAdmin }) {
  const visitedKeys = new Set();
  const files = new Set();

  function visit(key) {
    if (visitedKeys.has(key)) return;
    const chunk = manifest[key];
    if (!chunk) return;
    if (skipAdmin && isAdminChunk(key, chunk)) return;

    visitedKeys.add(key);
    if (chunk.file) files.add(chunk.file);
    for (const css of chunk.css ?? []) files.add(css);

    for (const dep of chunk.imports ?? []) visit(dep);
    if (followDynamic) {
      for (const dep of chunk.dynamicImports ?? []) visit(dep);
    }
  }

  for (const key of startKeys) visit(key);
  return { visitedKeys, files };
}

function formatKb(bytes) {
  return `${(bytes / 1000).toFixed(2)} kB`;
}

const distDir = process.argv[2] ?? "dist";
const manifestPath = join(distDir, ".vite", "manifest.json");
const assetsDir = join(distDir, "assets");

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

const initialGraph = collectGraph(manifest, ["index.html"], {
  followDynamic: false,
  skipAdmin: false,
});

const leakedAdminChunks = [...initialGraph.visitedKeys].filter((key) =>
  isAdminChunk(key, manifest[key]),
);

if (leakedAdminChunks.length > 0) {
  console.error(
    `Admin code must be lazy-loaded and excluded from the initial public bundle: ${leakedAdminChunks.join(", ")}`,
  );
  process.exitCode = 1;
}

const publicGraph = collectGraph(manifest, ["index.html"], {
  followDynamic: true,
  skipAdmin: true,
});

const adminStartKeys = Object.keys(manifest).filter((key) =>
  isAdminChunk(key, manifest[key]),
);

const adminGraph = collectGraph(manifest, adminStartKeys, {
  followDynamic: true,
  skipAdmin: false,
});

const adminOnlyFiles = new Set(
  [...adminGraph.files].filter((file) => !publicGraph.files.has(file)),
);

const allEmittedAssets = existsSync(assetsDir)
  ? readdirSync(assetsDir)
      .filter((name) => /\.(js|css)$/.test(name))
      .map((name) => `assets/${name}`)
  : [];

const publicFiles = new Set(publicGraph.files);
for (const asset of allEmittedAssets) {
  if (!publicFiles.has(asset) && !adminOnlyFiles.has(asset)) {
    publicFiles.add(asset);
  }
}

const byExtension = (files, ext) =>
  [...files].filter((file) => file.endsWith(ext));

const budgets = [
  {
    name: "Public Initial JavaScript",
    files: byExtension(initialGraph.files, ".js"),
    raw: 380000,
    gzip: 125000,
    allowEmpty: false,
  },
  {
    name: "Public Initial CSS",
    files: byExtension(initialGraph.files, ".css"),
    raw: 65000,
    gzip: 14000,
    allowEmpty: false,
  },
  {
    name: "Public Total JavaScript",
    files: byExtension(publicFiles, ".js"),
    raw: 900000,
    gzip: 280000,
    allowEmpty: false,
  },
  {
    name: "Public Total CSS",
    files: byExtension(publicFiles, ".css"),
    raw: 140000,
    gzip: 30000,
    allowEmpty: false,
  },
  {
    name: "Admin JavaScript",
    files: byExtension(adminOnlyFiles, ".js"),
    raw: 1000000,
    gzip: 320000,
    allowEmpty: true,
  },
  {
    name: "Admin CSS",
    files: byExtension(adminOnlyFiles, ".css"),
    raw: 150000,
    gzip: 32000,
    allowEmpty: true,
  },
];

for (const budget of budgets) {
  let raw = 0;
  let gzip = 0;

  for (const file of budget.files) {
    const bytes = readFileSync(join(distDir, file));
    raw += bytes.length;
    gzip += gzipSync(bytes).length;
  }

  const emptyNote =
    budget.files.length === 0 && budget.allowEmpty
      ? " (no admin chunks emitted)"
      : "";

  console.log(
    `${budget.name}: ${formatKb(raw)} / ${formatKb(budget.raw)} raw, ${formatKb(gzip)} / ${formatKb(budget.gzip)} gzip${emptyNote}`,
  );

  if (
    (!budget.allowEmpty && budget.files.length === 0) ||
    raw > budget.raw ||
    gzip > budget.gzip
  ) {
    console.error(`${budget.name} exceeds its budget or was not found.`);
    process.exitCode = 1;
  }
}
