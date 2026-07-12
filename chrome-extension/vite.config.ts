import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  resolve: {
    alias: {
      "libsodium-wrappers-sumo": resolve(__dirname, "node_modules/libsodium-wrappers-sumo/dist/modules-sumo-esm/libsodium-wrappers.mjs"),
      "libsodium-sumo": resolve(__dirname, "node_modules/libsodium-sumo/dist/modules-sumo-esm/libsodium-sumo.mjs")
    }
  },
  build: {
    outDir: mode === "test" ? "dist-tests" : "dist",
    emptyOutDir: mode !== "content",
    sourcemap: true,
    rollupOptions: mode === "test" ? {
      input: { "tests/run": resolve(__dirname, "src/tests/run.ts") },
      output: { format: "iife", entryFileNames: "[name].js" }
    } : mode === "content" ? {
      input: { "content/content-script": resolve(__dirname, "src/content/content-script.ts") },
      output: { format: "iife", entryFileNames: "[name].js" }
    } : {
      input: { "popup/index": resolve(__dirname, "src/popup/index.html"), "background/service-worker": resolve(__dirname, "src/background/service-worker.ts") },
      output: { format: "es", entryFileNames: "[name].js", chunkFileNames: "chunks/[name]-[hash].js", assetFileNames: "assets/[name]-[hash][extname]" }
    }
  }
}));
