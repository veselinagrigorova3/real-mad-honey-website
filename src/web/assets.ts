/** Hashed asset URLs, filled from public/build/manifest.json at start-up. */
export const assets: Record<string, string> = {
  main: "/build/main.js",
  checkout: "/build/checkout.js",
};
export function setAssets(m: Record<string, string>) {
  Object.assign(assets, m);
}
