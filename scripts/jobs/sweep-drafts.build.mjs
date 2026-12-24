// Bundles the draft sweep job (issue 111) into dist/sweep-drafts.mjs with
// esbuild, following scripts/fetch-figures.build.mjs: one self-contained ESM
// file with postgres bundled in, so the CronJob runs it from the app image with
// no extra install. dist/ is gitignored; `npm run build` regenerates it.
//
// The metafile check fails the build if the output still imports anything that
// is not a Node built-in.

import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { isBuiltin } from "node:module";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const entry = resolve(root, "scripts/jobs/sweep-drafts.ts");
const outfile = resolve(root, "dist/sweep-drafts.mjs");

const result = await build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile,
  sourcemap: false,
  legalComments: "none",
  metafile: true,
  // Define require under ESM so any CommonJS dependency bundled in still works.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});

// Fail if the bundle still imports anything that is not a Node built-in.
const offenders = new Set();
for (const output of Object.values(result.metafile?.outputs ?? {})) {
  for (const imported of output.imports ?? []) {
    const name = imported.path;
    const builtin =
      name.startsWith("node:") || isBuiltin(name.replace(/^node:/, ""));
    if (!builtin) offenders.add(name);
  }
}

if (offenders.size > 0) {
  console.error(
    `sweep-drafts.build: bundle has non-built-in imports: ${[...offenders]
      .sort()
      .join(", ")}`,
  );
  process.exit(1);
}

console.log("sweep-drafts.build: wrote dist/sweep-drafts.mjs");
