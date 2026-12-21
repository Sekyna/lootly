// Procedural foil-pack artwork, same visual language as the cards (card-svg.ts).
// A crimped pouch with a holo sheen, the LOOTLY mark, fanned card silhouettes and labels.

interface PackStyle { deep: string; mid: string; accent: string; light: string; label: string }

const STYLES: Record<number, PackStyle> = {
  0: { deep: "#140c33", mid: "#4b2bb8", accent: "#9d86ff", light: "#e5ddff", label: "STARTER" }, // Starter: violet
  1: { deep: "#241503", mid: "#9a6b12", accent: "#f5c451", light: "#fff0c2", label: "ARENA" }, // Arena: gold
};

function crimp(y: number, w: number, teeth = 18, h = 7) {
  const step = w / teeth;
  let d = `M0 ${y}`;
  for (let i = 0; i < teeth; i++) d += ` L${(i + 0.5) * step} ${y - h} L${(i + 1) * step} ${y}`;
  return d;
}

/** Closed pouch outline: crimped top (left to right), right edge, crimped bottom (right to left). */
function pouch(w: number, h: number, teeth = 18, d = 7, inset = 14) {
  const step = w / teeth;
  let path = `M0 ${inset}`;
  for (let i = 0; i < teeth; i++) path += ` L${(i + 0.5) * step} ${inset - d} L${(i + 1) * step} ${inset}`;
  path += ` L${w} ${h - inset}`;
  for (let i = teeth - 1; i >= 0; i--) path += ` L${(i + 0.5) * step} ${h - inset + d} L${i * step} ${h - inset}`;
  return path + " Z";
}

export function packSvg(id: number, name: string, cards: number): string {
  const s = STYLES[id] ?? STYLES[0];
  const W = 240, H = 360;
  const n = Math.min(cards, 5);
  const fan = Array.from({ length: n }, (_, i) => {
    const angle = (i - (n - 1) / 2) * 9, x = 120 + (i - (n - 1) / 2) * 10;
    return `<g transform="rotate(${angle} ${x} 250)"><rect x="${x - 34}" y="128" width="68" height="96" rx="7" fill="#0b0a12" stroke="${s.accent}" stroke-opacity="${0.35 + i * 0.12}" stroke-width="1.5"/><rect x="${x - 26}" y="136" width="52" height="54" rx="4" fill="${s.mid}" fill-opacity=".55"/></g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>
  <linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s.mid}"/><stop offset=".55" stop-color="${s.deep}"/><stop offset="1" stop-color="#07060c"/></linearGradient>
  <linearGradient id="holo" x1="0" y1="0" x2="1" y2="1">
    <stop offset=".2" stop-color="#ffffff" stop-opacity="0"/><stop offset=".42" stop-color="${s.light}" stop-opacity=".22"/>
    <stop offset=".5" stop-color="#7cf3ff" stop-opacity=".14"/><stop offset=".58" stop-color="${s.light}" stop-opacity=".2"/><stop offset=".8" stop-color="#ffffff" stop-opacity="0"/>
  </linearGradient>
  <radialGradient id="glow" cx=".5" cy=".55" r=".45"><stop offset="0" stop-color="${s.accent}" stop-opacity=".45"/><stop offset="1" stop-color="${s.accent}" stop-opacity="0"/></radialGradient>
  <clipPath id="pouch"><path d="${pouch(W, H)}"/></clipPath>
</defs>
<g clip-path="url(#pouch)">
  <rect width="${W}" height="${H}" fill="url(#foil)"/>
  ${Array.from({ length: 14 }, (_, i) => `<line x1="${i * 22 - 60}" y1="0" x2="${i * 22 + 60}" y2="${H}" stroke="${s.light}" stroke-opacity=".05" stroke-width="6"/>`).join("")}
  <rect x="0" y="0" width="${W}" height="30" fill="#000" fill-opacity=".25"/>
  <rect x="0" y="${H - 30}" width="${W}" height="30" fill="#000" fill-opacity=".25"/>
  <circle cx="120" cy="200" r="110" fill="url(#glow)"/>
  ${fan}
  <g transform="translate(96 58) scale(1.5)">
    <rect x="6" y="3" width="18" height="25" rx="4" transform="rotate(-10 15 15.5)" fill="${s.accent}"/>
    <rect x="9" y="5" width="18" height="25" rx="4" transform="rotate(6 18 17.5)" fill="#0b0b13" stroke="${s.light}" stroke-width="1.4"/>
    <path d="M14.5 11.5v9.5h6" fill="none" stroke="${s.light}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" transform="rotate(6 18 17.5)"/>
  </g>
  <text x="120" y="48" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="11" font-weight="800" letter-spacing="4" fill="${s.light}" fill-opacity=".85">LOOTLY · SEASON 1</text>
  <rect x="24" y="262" width="192" height="64" rx="10" fill="#07060c" fill-opacity=".72" stroke="${s.accent}" stroke-opacity=".35"/>
  <text x="120" y="290" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="900" letter-spacing="1" fill="#ffffff">${s.label} PACK</text>
  <text x="120" y="312" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="11" font-weight="700" letter-spacing="2.5" fill="${s.accent}">${cards} CARDS · VRF SEALED</text>
  <rect width="${W}" height="${H}" fill="url(#holo)"/>
</g>
<path d="${crimp(14, W)}" fill="none" stroke="${s.accent}" stroke-opacity=".6" stroke-width="1.5"/>
<path d="${crimp(H - 14, W)}" fill="none" stroke="${s.accent}" stroke-opacity=".6" stroke-width="1.5"/>
<title>${name}</title>
</svg>`.replace(/(\d+\.\d)\d+/g, "$1");
}

export const packImageSrc = (id: number, name: string, cards: number) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(packSvg(id, name, cards))}`;
