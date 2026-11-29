// Exports the neutral hero mockup as static files (SVG + PNG crops) into docs/art/.
//   npm run art
// The storefront itself renders the SVG inline and never needs an image service.
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { jarSvg } from "../src/web/art.ts";
import { launch } from "./lib/harness.mjs";

mkdirSync("docs/art", { recursive: true });
const svg = jarSvg({ title: "Neutral bamboo jar mockup (no label)", id: "jar" }).value;
writeFileSync("docs/art/hero-jar.svg", svg);

const scene = (w, h) => `<!doctype html><html><body style="margin:0">
<div style="width:${w}px;height:${h}px;position:relative;overflow:hidden;
background:radial-gradient(60% 90% at 78% 22%,rgba(255,210,140,.55),rgba(255,210,140,0) 70%),radial-gradient(80% 60% at 20% 100%,rgba(120,80,40,.08),rgba(120,80,40,0) 70%),linear-gradient(180deg,#F4ECDD,#EADFCB)">
<div style="position:absolute;inset:12% 8% 8%">${svg.replace("<svg ", '<svg style="width:100%;height:100%" ')}</div></div></body></html>`;

const browser = await launch();
const out = [];
for (const [name, w, h] of [["hero-mobile-4x5", 800, 1000], ["hero-desktop-4x3", 1200, 900]]) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await p.setContent(scene(w, h));
  const file = `docs/art/${name}.jpg`;
  await p.screenshot({ path: file, type: "jpeg", quality: 82 });
  out.push(`${file} ${(statSync(file).size / 1024).toFixed(0)} KB`);
  await p.close();
}
await browser.close();
console.log(["docs/art/hero-jar.svg", ...out].join("\n"));
