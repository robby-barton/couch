import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/cli/index.ts"],
  format: ["esm"],
  clean: true,
  sourcemap: true,
  external: ["node-pty", "better-sqlite3", "@node-rs/argon2"],
});
