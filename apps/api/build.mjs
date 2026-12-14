import { build } from "esbuild";
import { fileURLToPath } from "node:url";

await build({
  entryPoints: ["src/server.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outfile: "dist/server.js",
  packages: "external",
  alias: {
    "@victoria/domain": fileURLToPath(new URL("../../packages/domain/src/index.ts", import.meta.url)),
  },
});
