/**
 * Neutral hero art, drawn in code so the preview needs no licensed image and no
 * connection to an image service. It follows the brief's Higgsfield prompt: one small,
 * unbranded cylindrical bamboo container with a closed lid, natural grain, soft amber
 * side light from the right, a contact shadow and an eye-level three-quarter view.
 * No lettering, insignia, mountains, people, awards or laboratory marks.
 *
 * Replace with cleared photography of the exact 50 g pack once approved (brief §5).
 */
import { esc, raw, type Raw } from "./html.js";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Vertical bamboo fibres with a slight wander. */
function grain(x0: number, x1: number, y0: number, y1: number, seed: number, density: number) {
  const r = rng(seed);
  const out: string[] = [];
  for (let x = x0; x < x1; x += density * (0.55 + r() * 0.9)) {
    const w = (0.35 + r() * 0.9).toFixed(2);
    const o = (0.06 + r() * 0.16).toFixed(3);
    const dark = r() > 0.82;
    const wob = (r() - 0.5) * 2.4;
    const mid = (y0 + y1) / 2 + (r() - 0.5) * 40;
    const yStart = y0 + r() * 6;
    const yEnd = y1 - r() * 6;
    out.push(
      `<path d="M${x.toFixed(1)} ${yStart.toFixed(1)}Q${(x + wob).toFixed(1)} ${mid.toFixed(1)} ${(x + wob * 0.4).toFixed(1)} ${yEnd.toFixed(1)}" stroke="${dark ? "#5A3A1A" : "#6E4A24"}" stroke-width="${w}" stroke-opacity="${dark ? (Number(o) + 0.12).toFixed(3) : o}"/>`,
    );
    if (r() > 0.9) {
      // a short pale fleck
      const fy = y0 + r() * (y1 - y0);
      out.push(`<path d="M${(x + 1).toFixed(1)} ${fy.toFixed(1)}v${(6 + r() * 14).toFixed(1)}" stroke="#F6E2B8" stroke-width="0.7" stroke-opacity="0.35"/>`);
    }
  }
  return out.join("");
}

export function jarSvg(opts: { title: string; id?: string; className?: string; animatable?: boolean }): Raw {
  const id = opts.id ?? "jar";
  // Geometry
  const cx = 200;
  const bodyRx = 78;
  const ry = 17;
  const bodyTop = 168;
  const bodyBottom = 392;
  const lidRx = 84;
  const lidTop = 118;
  const lidBottom = 172;
  const L = cx - bodyRx;
  const R = cx + bodyRx;
  const LL = cx - lidRx;
  const LR = cx + lidRx;

  const bodyPath = `M${L} ${bodyTop}V${bodyBottom}A${bodyRx} ${ry} 0 0 0 ${R} ${bodyBottom}V${bodyTop}Z`;
  const lidPath = `M${LL} ${lidTop}V${lidBottom}A${lidRx} ${ry + 1} 0 0 0 ${LR} ${lidBottom}V${lidTop}Z`;

  const a11y = opts.title ? `role="img" aria-labelledby="${id}-t"` : `aria-hidden="true" focusable="false"`;
  const svg = `<svg class="${esc(opts.className ?? "jar")}" viewBox="0 0 400 440" ${a11y} xmlns="http://www.w3.org/2000/svg">
${opts.title ? `<title id="${id}-t">${esc(opts.title)}</title>` : ""}
<defs>
  <linearGradient id="${id}-body" x1="0" x2="1" y1="0" y2="0">
    <stop offset="0" stop-color="#6F4A26"/>
    <stop offset=".18" stop-color="#9A7140"/>
    <stop offset=".46" stop-color="#C39A61"/>
    <stop offset=".7" stop-color="#E4C48C"/>
    <stop offset=".84" stop-color="#D4AF72"/>
    <stop offset=".95" stop-color="#A47A43"/>
    <stop offset="1" stop-color="#8C6535"/>
  </linearGradient>
  <linearGradient id="${id}-lid" x1="0" x2="1" y1="0" y2="0">
    <stop offset="0" stop-color="#66431F"/>
    <stop offset=".2" stop-color="#916839"/>
    <stop offset=".5" stop-color="#BB9158"/>
    <stop offset=".72" stop-color="#DDBB81"/>
    <stop offset=".88" stop-color="#C9A266"/>
    <stop offset="1" stop-color="#85602F"/>
  </linearGradient>
  <radialGradient id="${id}-top" cx=".68" cy=".38" r=".75">
    <stop offset="0" stop-color="#EFD7A6"/>
    <stop offset=".55" stop-color="#D6B178"/>
    <stop offset="1" stop-color="#A57B45"/>
  </radialGradient>
  <linearGradient id="${id}-shade" x1="0" x2="0" y1="0" y2="1">
    <stop offset="0" stop-color="#3B2410" stop-opacity=".38"/>
    <stop offset=".12" stop-color="#3B2410" stop-opacity="0"/>
    <stop offset=".86" stop-color="#3B2410" stop-opacity="0"/>
    <stop offset="1" stop-color="#2A190B" stop-opacity=".34"/>
  </linearGradient>
  <radialGradient id="${id}-contact" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#2B1C10" stop-opacity=".5"/>
    <stop offset=".6" stop-color="#2B1C10" stop-opacity=".18"/>
    <stop offset="1" stop-color="#2B1C10" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="${id}-cast" cx=".62" cy=".5" r=".5">
    <stop offset="0" stop-color="#3A2614" stop-opacity=".22"/>
    <stop offset="1" stop-color="#3A2614" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="${id}-sweep" x1="0" x2="1" y1="0" y2="0">
    <stop offset="0" stop-color="#FFE9BE" stop-opacity="0"/>
    <stop offset=".5" stop-color="#FFE9BE" stop-opacity=".42"/>
    <stop offset="1" stop-color="#FFE9BE" stop-opacity="0"/>
  </linearGradient>
  <clipPath id="${id}-clip-body"><path d="${bodyPath}"/></clipPath>
  <clipPath id="${id}-clip-lid"><path d="${lidPath}"/></clipPath>
  <clipPath id="${id}-clip-all"><path d="${bodyPath}"/><path d="${lidPath}"/><ellipse cx="${cx}" cy="${lidTop}" rx="${lidRx}" ry="${ry + 1}"/></clipPath>
</defs>
<ellipse cx="${cx - 70}" cy="${bodyBottom + 10}" rx="150" ry="26" fill="url(#${id}-cast)"/>
<ellipse cx="${cx - 6}" cy="${bodyBottom + 4}" rx="${bodyRx + 26}" ry="${ry + 6}" fill="url(#${id}-contact)"/>
<g clip-path="url(#${id}-clip-body)">
  <path d="${bodyPath}" fill="url(#${id}-body)"/>
  <g fill="none">${grain(L, R, bodyTop, bodyBottom + ry, 7, 3.1)}</g>
  <path d="M${L} 318Q${cx} ${318 + ry * 1.9} ${R} 318" stroke="#5B3B1C" stroke-opacity=".35" stroke-width="1.6" fill="none"/>
  <path d="M${L} 321Q${cx} ${321 + ry * 1.9} ${R} 321" stroke="#F3DCAE" stroke-opacity=".38" stroke-width="1.1" fill="none"/>
  <rect x="${L}" y="${bodyTop}" width="${bodyRx * 2}" height="${bodyBottom - bodyTop + ry}" fill="url(#${id}-shade)"/>
  <path d="M${R - 4} ${bodyTop + 8}V${bodyBottom - 4}" stroke="#FCE9C2" stroke-opacity=".45" stroke-width="1.4"/>
</g>
<g clip-path="url(#${id}-clip-lid)">
  <path d="${lidPath}" fill="url(#${id}-lid)"/>
  <g fill="none">${grain(LL, LR, lidTop, lidBottom + ry, 23, 3.4)}</g>
  <rect x="${LL}" y="${lidBottom - 8}" width="${lidRx * 2}" height="${ry + 10}" fill="#2E1C0D" fill-opacity=".12"/>
  <path d="M${LR - 4} ${lidTop + 6}V${lidBottom}" stroke="#FCE9C2" stroke-opacity=".5" stroke-width="1.3"/>
</g>
<path d="M${LL} ${lidBottom}A${lidRx} ${ry + 1} 0 0 0 ${LR} ${lidBottom}" fill="none" stroke="#3A2410" stroke-opacity=".55" stroke-width="1.4"/>
<path d="M${L + 2} ${lidBottom + 6}A${bodyRx} ${ry} 0 0 0 ${R - 2} ${lidBottom + 6}" fill="none" stroke="#2E1C0D" stroke-opacity=".18" stroke-width="5"/>
<ellipse cx="${cx}" cy="${lidTop}" rx="${lidRx}" ry="${ry + 1}" fill="url(#${id}-top)"/>
<g fill="none" stroke="#7A5530" stroke-opacity=".16">
  <ellipse cx="${cx + 4}" cy="${lidTop}" rx="${lidRx - 14}" ry="${ry - 4}"/>
  <ellipse cx="${cx + 6}" cy="${lidTop}" rx="${lidRx - 32}" ry="${ry - 8}"/>
  <ellipse cx="${cx + 8}" cy="${lidTop}" rx="${lidRx - 52}" ry="${ry - 11}"/>
</g>
<ellipse cx="${cx}" cy="${lidTop}" rx="${lidRx}" ry="${ry + 1}" fill="none" stroke="#5E3E1E" stroke-opacity=".35" stroke-width="1"/>
<path d="M${cx + 28} ${lidTop - ry + 2}A${lidRx} ${ry + 1} 0 0 1 ${LR - 2} ${lidTop - 2}" fill="none" stroke="#FFF1D2" stroke-opacity=".6" stroke-width="1.5"/>
${opts.animatable ? `<g clip-path="url(#${id}-clip-all)" class="jar__sweep" aria-hidden="true"><rect x="-140" y="90" width="120" height="340" fill="url(#${id}-sweep)"/></g>` : ""}
</svg>`;
  return raw(svg.replace(/\n\s*/g, ""));
}

/** EU "℮" estimated-quantity mark (no web font carries this glyph). */
export function estimatedMark(label: string): Raw {
  return raw(
    `<svg class="e-mark" viewBox="0 0 20 20" role="img" aria-label="${esc(label)}"><path d="M3.2 10.2h13.4a6.6 6.6 0 1 0-1.95 4.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  );
}

/** Bottom-of-jar diagram for the batch lookup. */
export function lotDiagram(opts: { alt: string; lotLabel: string; bestLabel: string; code: string; best: string }): Raw {
  return raw(
    `<svg class="lot-diagram" viewBox="0 0 320 200" role="img" aria-label="${esc(opts.alt)}"><defs><radialGradient id="ld-g" cx=".6" cy=".4" r=".7"><stop offset="0" stop-color="#E7C98F"/><stop offset="1" stop-color="#A97F47"/></radialGradient></defs>` +
      `<ellipse cx="160" cy="100" rx="128" ry="84" fill="url(#ld-g)"/><ellipse cx="160" cy="100" rx="128" ry="84" fill="none" stroke="#5E3E1E" stroke-opacity=".4"/>` +
      `<rect x="72" y="66" width="176" height="70" rx="3" fill="#FFFCF5" stroke="#261C17" stroke-width="1.2"/>` +
      `<text x="86" y="92" font-family="Source Sans 3, Arial, sans-serif" font-size="13" fill="#63574B">${esc(opts.lotLabel)}</text>` +
      `<text x="86" y="110" font-family="Source Sans 3, Arial, sans-serif" font-size="16" font-weight="600" letter-spacing="1" fill="#261C17">${esc(opts.code)}</text>` +
      `<text x="86" y="128" font-family="Source Sans 3, Arial, sans-serif" font-size="12" fill="#63574B">${esc(opts.bestLabel)} ${esc(opts.best)}</text>` +
      `<path d="M262 40l-30 26" stroke="#77390F" stroke-width="2" fill="none" marker-end="url(#ld-a)"/>` +
      `<defs><marker id="ld-a" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0 0L8 4L0 8z" fill="#77390F"/></marker></defs></svg>`,
  );
}
