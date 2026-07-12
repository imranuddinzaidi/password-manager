import { build } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await build({
  entryPoints: ["src/background/index.ts", "src/content/index.ts", "src/popup/index.ts"],
  outdir: "dist",
  outbase: "src",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["firefox121"],
  sourcemap: true,
  legalComments: "none"
});
await build({
  entryPoints: ["src/tests/run.ts"],
  outdir: "dist/tests",
  bundle: true,
  format: "esm",
  platform: "node",
  target: ["node20"],
  legalComments: "none"
});
await cp("public", "dist", { recursive: true });
