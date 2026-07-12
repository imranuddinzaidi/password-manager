import { cp, mkdir } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const dist = new URL("../dist/", import.meta.url);
await mkdir(dist, { recursive: true });
await cp(new URL("manifest.json", root), new URL("manifest.json", dist));
await cp(new URL("src/popup/index.html", dist), new URL("popup/index.html", dist));
