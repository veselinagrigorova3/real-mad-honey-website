// Builds the offline single-file preview: dist-static/real-mad-honey-preview.html
//   npm run build:static
// One self-contained HTML file (scripts, styles and fonts inlined). Open it by double-clicking.
// It is a private review copy: the brand name is used under the open terms with the supplier,
// so share it only with people who are allowed to see the concept.
import * as esbuild from "esbuild";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";

const js = await esbuild.build({
  entryPoints: ["src/static/entry.ts"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2020", "safari15", "chrome100", "firefox100"],
  minify: true,
  write: false,
  legalComments: "none",
  logLevel: "warning",
});
const code = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");

let css = (await esbuild.transform(readFileSync("src/web/styles.css", "utf8"), { loader: "css", minify: true })).code;
css = css.replace(/url\(\/fonts\/([a-z0-9-]+\.woff2)\)/g, (_m, f) => `url(data:font/woff2;base64,${readFileSync(`public/fonts/${f}`).toString("base64")})`);

const favicon = `data:image/svg+xml;base64,${readFileSync("public/favicon.svg").toString("base64")}`;
const html = `<!doctype html>
<html lang="bg">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>Real Mad Honey · офлайн преглед</title>
<link rel="icon" href="${favicon}">
<style>${css}</style>
</head>
<body>
<noscript><p style="padding:2rem">Този офлайн преглед изисква JavaScript. · This offline preview needs JavaScript.</p></noscript>
<script type="module">${code}</script>
</body>
</html>
`;
mkdirSync("dist-static", { recursive: true });
const out = "dist-static/real-mad-honey-preview.html";
writeFileSync(out, html);
console.log(`${out} ${(statSync(out).size / 1024).toFixed(0)} KB`);
