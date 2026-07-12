import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const ignored = new Set(["node_modules", "dist", ".gradle", "build", ".git"]);
const patterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /AIza[0-9A-Za-z_-]{35}/,
  /ghp_[0-9A-Za-z]{36}/,
  /(?:client_secret|refresh_token)\s*[:=]\s*["'][^"']{12,}/i
];
function walk(directory) {
  for (const entry of readdirSync(directory)) {
    if (ignored.has(entry)) continue;
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (statSync(path).size < 1_000_000) {
      const text = readFileSync(path, "utf8");
      if (patterns.some((pattern) => pattern.test(text))) throw new Error(`Possible committed secret: ${path}`);
    }
  }
}
walk(root);
console.log("Secret scan passed.");
