// Builds hashed client bundles + minified CSS (always) and the server bundle (unless --client).
import * as esbuild from "esbuild";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const clientOnly = process.argv.includes("--client");
const out = "public/build";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const client = await esbuild.build({
  entryPoints: { main: "src/client/main.ts", checkout: "src/client/checkout.ts" },
  bundle: true,
  format: "esm",
  target: ["es2020", "safari15", "chrome100", "firefox100"],
  minify: true,
  outdir: out,
  entryNames: "[name]-[hash]",
  metafile: true,
  legalComments: "none",
  logLevel: "warning",
});

const manifest = {};
for (const [file, meta] of Object.entries(client.metafile.outputs)) {
  if (!meta.entryPoint) continue;
  const name = basename(meta.entryPoint).replace(/\.ts$/, "");
  manifest[name] = "/" + file.replace(/^public\//, "");
}

const css = await esbuild.transform(readFileSync("src/web/styles.css", "utf8"), { loader: "css", minify: true, target: ["safari14", "chrome100"] });
writeFileSync(`${out}/styles.css`, css.code);
writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));

const sizes = readdirSync(out).map((f) => `${f} ${(readFileSync(`${out}/${f}`).length / 1024).toFixed(1)} KB`);
console.log("client:", sizes.join(" · "));

if (!clientOnly) {
  await esbuild.build({
    entryPoints: ["src/server.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    outfile: "dist/server.js",
    packages: "external",
    logLevel: "warning",
  });
  console.log("server: dist/server.js");
}
