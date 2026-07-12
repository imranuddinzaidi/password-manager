import { existsSync } from "node:fs";
import { resolve } from "node:path";

if (!existsSync(resolve(import.meta.dirname, "..", "LICENSE"))) throw new Error("LICENSE is required");
console.log("Repository license present. Dependency license review is required before adding dependencies.");
