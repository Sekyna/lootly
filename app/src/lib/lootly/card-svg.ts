// Procedural, deterministic card artwork (no external images). Used by the UI and by
// /api/card/[id]/image so onchain metadata URIs resolve to the same art.
//
// Anatomy: rarity frame → art window (category palette, seeded pattern, kind emblem)
// → header (set mark + rarity gems) → name plate (name, kind · category, flavor, serial).
import { CARD_TEMPLATES, CATEGORIES, RARITIES, RARITY_COLORS } from "./catalog";

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed: number) {
  let x = seed || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; };
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// [deep, mid, accent, highlight] per category
const PALETTES = [
  ["#1b1040", "#4b2bb8", "#ff6ad5", "#ffd1f3"], // music
  ["#061a2e", "#0f5f9e", "#36d1ff", "#c9f2ff"], // esports
  ["#071d16", "#14714f", "#3ddc97", "#d2ffe9"], // gaming
  ["#260d24", "#8a2f6b", "#ff8a5c", "#ffe0cf"], // internet culture
  ["#140f33", "#4232a8", "#8fb4ff", "#e3eaff"], // creators
  ["#241205", "#9a4a12", "#ffb347", "#fff0d6"], // sports entertainment
  ["#06201f", "#0f6f6a", "#5cf2d6", "#d8fff7"], // viral
];

type P = string[];

// ---------------------------------------------------------------- patterns
function pattern(kind: number, r: () => number, p: P): string {
  const out: string[] = [];
  switch (kind % 5) {
    case 0: // diagonal speed lines
      for (let i = -8; i < 20; i++) out.push(`<line x1="${i * 26}" y1="0" x2="${i * 26 + 180}" y2="300" stroke="${p[2]}" stroke-opacity="${0.05 + r() * 0.08}" stroke-width="${1 + r() * 5}"/>`);
      break;
    case 1: // halftone dots fading downward
      for (let y = 0; y < 300; y += 14) for (let x = (y / 14) % 2 ? 7 : 0; x < 300; x += 14) {
        out.push(`<circle cx="${x}" cy="${y}" r="${(1.6 * (1 - y / 320)).toFixed(2)}" fill="${p[3]}" fill-opacity=".22"/>`);
      }
      break;
    case 2: // hex grid
      for (let row = 0; row < 14; row++) for (let col = 0; col < 9; col++) {
        const cx = col * 36 + (row % 2 ? 18 : 0), cy = row * 22, s = 12;
        const pts = Array.from({ length: 6 }, (_, k) => `${(cx + s * Math.cos((Math.PI / 3) * k + Math.PI / 6)).toFixed(1)},${(cy + s * Math.sin((Math.PI / 3) * k + Math.PI / 6)).toFixed(1)}`).join(" ");
        out.push(`<polygon points="${pts}" fill="none" stroke="${p[2]}" stroke-opacity="${r() < 0.15 ? 0.35 : 0.08}"/>`);
      }
      break;
    case 3: // topographic rings
      for (let i = 0; i < 12; i++) out.push(`<ellipse cx="${60 + r() * 180}" cy="${40 + r() * 200}" rx="${30 + i * 14}" ry="${20 + i * 10}" fill="none" stroke="${p[3]}" stroke-opacity=".07"/>`);
      break;
    default: // light rays from top
      for (let i = 0; i < 14; i++) {
        const a = -70 + i * 10 + r() * 4;
        out.push(`<polygon points="150,-20 ${150 + 420 * Math.sin((a * Math.PI) / 180)},${-20 + 420 * Math.cos((a * Math.PI) / 180)} ${150 + 420 * Math.sin(((a + 4) * Math.PI) / 180)},${-20 + 420 * Math.cos(((a + 4) * Math.PI) / 180)}" fill="${p[3]}" fill-opacity="${0.03 + r() * 0.04}"/>`);
      }
  }
  return out.join("");
}

// ---------------------------------------------------------------- emblems (centred ~150,150)
function emblem(kind: string, r: () => number, p: P, initials: string): string {
  const glow = `<circle cx="150" cy="150" r="92" fill="url(#halo)"/>`;
  switch (kind) {
    case "Artist": {
      const bars = Array.from({ length: 21 }, (_, i) => {
        const x = 52 + i * 9.8, h = 10 + Math.abs(Math.sin(i * 0.9 + r() * 2)) * (i > 7 && i < 13 ? 20 : 62);
        return `<rect x="${x}" y="${150 - h / 2}" width="5" height="${h}" rx="2.5" fill="${p[2]}" fill-opacity="${i > 7 && i < 13 ? 0.25 : 0.75}"/>`;
      }).join("");
      return `${glow}${bars}
<rect x="128" y="88" width="44" height="74" rx="22" fill="#0c0b14" stroke="${p[3]}" stroke-width="3"/>
${Array.from({ length: 5 }, (_, i) => `<line x1="132" y1="${100 + i * 11}" x2="168" y2="${100 + i * 11}" stroke="${p[3]}" stroke-opacity=".35" stroke-width="2"/>`).join("")}
<path d="M114 140 a36 36 0 0 0 72 0" fill="none" stroke="${p[3]}" stroke-width="4" stroke-linecap="round"/>
<line x1="150" y1="176" x2="150" y2="200" stroke="${p[3]}" stroke-width="4"/><line x1="130" y1="202" x2="170" y2="202" stroke="${p[3]}" stroke-width="4" stroke-linecap="round"/>`;
    }
    case "Team":
      return `${glow}
<path d="M150 68 L212 90 V146 C212 186 186 212 150 228 C114 212 88 186 88 146 V90 Z" fill="#0c0b14" stroke="${p[2]}" stroke-width="4"/>
<path d="M150 80 L200 98 V146 C200 179 179 200 150 214 C121 200 100 179 100 146 V98 Z" fill="${p[1]}" fill-opacity=".55"/>
<path d="M104 126 L150 104 L196 126" fill="none" stroke="${p[3]}" stroke-width="5" stroke-linejoin="round"/>
<path d="M108 142 L150 122 L192 142" fill="none" stroke="${p[2]}" stroke-width="3" stroke-linejoin="round" stroke-opacity=".8"/>
<text x="150" y="186" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="40" font-weight="700" fill="${p[3]}" letter-spacing="-1">${esc(initials)}</text>
${[0, 1, 2].map((i) => `<path d="M${132 + i * 18} 60 l4 8 9 1 -6.5 6 1.5 9 -8 -4.3 -8 4.3 1.5 -9 -6.5 -6 9 -1 z" fill="${p[2]}" fill-opacity="${i === 1 ? 1 : 0.6}"/>`).join("")}`;
    case "Event":
      return `${glow}
<polygon points="70,-10 118,170 96,170" fill="${p[3]}" fill-opacity=".10"/><polygon points="230,-10 182,170 204,170" fill="${p[3]}" fill-opacity=".10"/>
<path d="M114 92 H186 V112 C186 150 170 168 150 172 C130 168 114 150 114 112 Z" fill="${p[2]}" stroke="${p[3]}" stroke-width="3"/>
<path d="M114 100 C92 100 90 132 118 138 M186 100 C208 100 210 132 182 138" fill="none" stroke="${p[3]}" stroke-width="5" stroke-linecap="round"/>
<path d="M140 120 l10 -12 10 12 -10 12z" fill="#fff" fill-opacity=".55"/>
<rect x="142" y="172" width="16" height="18" fill="${p[3]}"/><rect x="122" y="190" width="56" height="14" rx="3" fill="#0c0b14" stroke="${p[3]}" stroke-width="3"/>
<rect x="110" y="204" width="80" height="12" rx="3" fill="${p[1]}" stroke="${p[3]}" stroke-width="2"/>`;
    case "Creator":
      return `${glow}
<circle cx="150" cy="148" r="66" fill="none" stroke="${p[2]}" stroke-opacity=".35" stroke-width="2" stroke-dasharray="4 7"/>
<rect x="96" y="104" width="108" height="86" rx="20" fill="#0c0b14" stroke="${p[3]}" stroke-width="3"/>
<circle cx="150" cy="147" r="30" fill="${p[1]}" stroke="${p[2]}" stroke-width="4"/><circle cx="150" cy="147" r="17" fill="#0c0b14"/>
<path d="M144 138 L160 147 L144 156 Z" fill="${p[3]}"/><circle cx="186" cy="118" r="5" fill="#ff5c7a"/>
<circle cx="${150 + 66 * Math.cos(r() * 6.28)}" cy="${148 + 66 * Math.sin(r() * 6.28)}" r="7" fill="${p[2]}"/>
<rect x="122" y="88" width="30" height="16" rx="4" fill="#0c0b14" stroke="${p[3]}" stroke-width="3"/>`;
    default: { // Moment: starburst + glyph
      const n = 16, pts = Array.from({ length: n * 2 }, (_, i) => {
        const rad = i % 2 ? 40 : 84 + r() * 10, a = (Math.PI / n) * i - Math.PI / 2;
        return `${(150 + rad * Math.cos(a)).toFixed(1)},${(150 + rad * Math.sin(a)).toFixed(1)}`;
      }).join(" ");
      return `${glow}<polygon points="${pts}" fill="${p[2]}" fill-opacity=".9"/>
<circle cx="150" cy="150" r="46" fill="#0c0b14" stroke="${p[3]}" stroke-width="3"/>
${[
  `<path d="M156 118 L134 156 H150 L142 184 L168 142 H152 Z" fill="${p[3]}"/>`,
  `<path d="M150 120 l8 18 20 2 -15 13 5 20 -18 -11 -18 11 5 -20 -15 -13 20 -2z" fill="${p[3]}"/>`,
  `<path d="M150 118 C164 136 172 146 168 162 C165 176 155 184 150 184 C140 184 130 174 132 160 C134 150 142 146 144 138 C148 146 152 150 156 148 C158 140 154 128 150 118 Z" fill="${p[3]}"/>`,
  `<path d="M150 182 C120 162 122 136 138 132 C146 130 150 138 150 142 C150 138 154 130 162 132 C178 136 180 162 150 182 Z" fill="${p[3]}"/>`,
][Math.floor(r() * 4)]}
${Array.from({ length: 6 }, () => `<circle cx="${40 + r() * 220}" cy="${40 + r() * 220}" r="${1 + r() * 2.5}" fill="#fff" fill-opacity=".8"/>`).join("")}`;
    }
  }
}

function wrap(text: string, max: number, lines = 2): string[] {
  const words = text.split(/\s+/), out: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) { out.push(cur.trim()); cur = w; } else cur += " " + w;
    if (out.length === lines) break;
  }
  if (out.length < lines && cur.trim()) out.push(cur.trim());
  if (out.length === lines && words.join(" ").length > out.join(" ").length) out[lines - 1] = out[lines - 1].replace(/[.,]?$/, "…");
  return out.slice(0, lines);
}

export function cardSvg(index: number, serial?: number): string {
  // Round every coordinate: Math.sin/cos can differ in the last digits between engines,
  // which would make server and browser renders (and hydration) disagree.
  return rawCardSvg(index, serial).replace(/(\d+\.\d)\d+/g, "$1");
}

function rawCardSvg(index: number, serial?: number): string {
  const t = CARD_TEMPLATES[index] ?? CARD_TEMPLATES[0];
  const h = hash(t.name);
  const r = rng(h);
  const p = PALETTES[t.category % PALETTES.length];
  const rc = RARITY_COLORS[t.rarity];
  const high = t.rarity >= 3;
  const cat = CATEGORIES.find((c) => c.id === t.category)?.label ?? "";
  const initials = t.name.replace(/^the\s+/i, "").split(/\s+/).map((w) => w.replace(/[^A-Za-z]/g, "")[0] ?? "").join("").slice(0, 2).toUpperCase();
  const flavor = wrap(t.blurb, 38);
  const gems = Array.from({ length: 6 }, (_, i) =>
    `<path d="M${226 + i * 9} 30 l3.5 -4.5 3.5 4.5 -3.5 4.5z" fill="${i <= t.rarity ? rc : "#ffffff"}" fill-opacity="${i <= t.rarity ? 1 : 0.18}"/>`).join("");
  // Legendary+ : rounded brackets framing the art window (inside the card, clear of all text).
  const corners = t.rarity >= 4
    ? [[20, 58, 1, 1], [280, 58, -1, 1], [20, 262, 1, -1], [280, 262, -1, -1]].map(([x, y, sx, sy]) =>
      `<path d="M${x} ${y + sy * 30} V${y + sy * 8} Q${x} ${y} ${x + sx * 8} ${y} H${x + sx * 30}" fill="none" stroke="${rc}" stroke-width="2" stroke-linecap="round"/>`).join("")
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420" width="300" height="420">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${p[1]}"/><stop offset=".55" stop-color="${p[0]}"/><stop offset="1" stop-color="#08070d"/></linearGradient>
  <radialGradient id="halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${p[2]}" stop-opacity=".45"/><stop offset="1" stop-color="${p[2]}" stop-opacity="0"/></radialGradient>
  <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${rc}"/><stop offset=".5" stop-color="${rc}" stop-opacity=".25"/><stop offset="1" stop-color="${rc}"/></linearGradient>
  <linearGradient id="holo" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#ff6ad5" stop-opacity=".0"/><stop offset=".3" stop-color="#7cf3ff" stop-opacity=".16"/>
    <stop offset=".5" stop-color="#fff59d" stop-opacity=".2"/><stop offset=".7" stop-color="#b28bff" stop-opacity=".16"/><stop offset="1" stop-color="#ff6ad5" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0c15" stop-opacity=".2"/><stop offset=".25" stop-color="#0d0c15" stop-opacity=".92"/><stop offset="1" stop-color="#08070d"/></linearGradient>
  <clipPath id="card"><rect x="10" y="10" width="280" height="400" rx="16"/></clipPath>
</defs>
<rect width="300" height="420" rx="22" fill="#08070d"/>
<rect x="3" y="3" width="294" height="414" rx="20" fill="none" stroke="url(#frame)" stroke-width="${high ? 4 : 2}"/>
<g clip-path="url(#card)">
  <rect width="300" height="420" fill="url(#bg)"/>
  <g>${pattern(h % 5, r, p)}</g>
  <g transform="translate(0,18)">${emblem(t.kind, r, p, initials)}</g>
  ${high ? `<rect width="300" height="420" fill="url(#holo)"/>` : ""}
  <rect x="10" y="268" width="280" height="142" fill="url(#plate)"/>
  <rect x="10" y="10" width="280" height="40" fill="#08070d" fill-opacity=".45"/>
  <text x="26" y="35" font-family="Helvetica, Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="2.6" fill="#ffffff" fill-opacity=".85">LOOTLY · S1</text>
  ${gems}
  <text x="26" y="318" font-family="Helvetica, Arial, sans-serif" font-size="${t.name.length > 18 ? 18 : 22}" font-weight="800" fill="#ffffff">${esc(t.name)}</text>
  <text x="26" y="338" font-family="Helvetica, Arial, sans-serif" font-size="11" font-weight="600" letter-spacing=".6" fill="${p[3]}" fill-opacity=".85">${esc(t.kind.toUpperCase())} · ${esc(cat.toUpperCase())}</text>
  ${flavor.map((l, i) => `<text x="26" y="${358 + i * 14}" font-family="Georgia, serif" font-style="italic" font-size="11" fill="#c9c9da" fill-opacity=".8">${esc(l)}</text>`).join("")}
  <line x1="26" y1="384" x2="274" y2="384" stroke="#ffffff" stroke-opacity=".08"/>
  <text x="26" y="400" font-family="Helvetica, Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="2.4" fill="${rc}">${RARITIES[t.rarity].toUpperCase()}</text>
  <text x="274" y="400" text-anchor="end" font-family="monospace" font-size="10.5" fill="#9a9ab3">${serial ? `#${String(serial).padStart(4, "0")}` : `${String(index + 1).padStart(2, "0")}/${CARD_TEMPLATES.length}`}</text>
</g>
${corners}
</svg>`;
}

export const cardImageSrc = (index: number, serial?: number) => `data:image/svg+xml;utf8,${encodeURIComponent(cardSvg(index, serial))}`;
