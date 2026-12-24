import { defineConfig } from "vite";

export default defineConfig({
  // Relative URLs keep terrain and vector assets local to the packaged Tauri app.
  base: "./",
  clearScreen: false,
  server: { strictPort: true, port: 1420 },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: { target: "es2022", minify: "esbuild", sourcemap: false }
});