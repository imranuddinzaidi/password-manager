import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const packageFiles = ["package.json", "chrome-extension/package.json", "firefox-extension/package.json"].filter((file) => existsSync(resolve(root, file)));
for (const file of packageFiles) {
  const pkg = JSON.parse(readFileSync(resolve(root, file), "utf8"));
  const dependencies = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  console.log(`${file}: ${Object.keys(dependencies).length} declared dependencies`);
  for (const [name, version] of Object.entries(dependencies).sort(([a], [b]) => a.localeCompare(b))) console.log(`  ${name}@${version}`);
}
