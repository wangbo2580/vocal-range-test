// Shared pieces for the two on-device range tools (the mic/upload test on /
// and the semitone calculator on /vocal-range-calculator/): piano-key strip
// geometry, the documented singer spans the compare panel lists, and the
// downloadable result card (a standalone SVG string). Pure TypeScript — no
// DOM, no React — so pages, tools and node checks import the same code.

// ---- Piano strip geometry ----

/** Semitone offsets from C that sit on a white key. */
export const WHITE_STEPS: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

export function keyIsBlack(midi: number): boolean {
  return !WHITE_STEPS.includes(((midi % 12) + 12) % 12);
}

/** The white keys the strip shows, as MIDI numbers, from low to high. */
export function whiteKeys(lowMidi: number, highMidi: number): number[] {
  const keys: number[] = [];
  for (let m = lowMidi; m <= highMidi; m += 1) if (!keyIsBlack(m)) keys.push(m);
  return keys;
}

/** The white key a MIDI note sits on: the nearest white key at or below it (a sharp snaps down). */
export function nearestWhiteMidi(midi: number): number {
  let m = Math.round(midi);
  while (keyIsBlack(m)) m -= 1;
  return m;
}

// ---- Documented singer spans (the compare panel) ----

export type SingerSpan = {
  name: string;
  /** The span as the panel prints it, hedged the way the sources are. */
  span: string;
  lowMidi: number;
  highMidi: number;
  /** Where the figure comes from, one short line — linked, because the claim names a source. */
  source: string;
  sourceHref: string;
};

// Spans as published analyses report them; endpoints differ between
// profiles, so the panel says so in its intro line. Each row links the
// profile the figure is read from.
export const COMPARE_SINGERS: readonly SingerSpan[] = [
  {
    name: "Axl Rose",
    span: "F1 – B♭6",
    lowMidi: 29,
    highMidi: 94,
    source: "documented analyses of his Guns N' Roses recordings",
    sourceHref: "https://en.wikipedia.org/wiki/Axl_Rose",
  },
  {
    name: "Mariah Carey",
    span: "C3 – G7",
    lowMidi: 48,
    highMidi: 103,
    source: "her five-octave range, as her album record shows it",
    sourceHref: "https://en.wikipedia.org/wiki/Mariah_Carey",
  },
  {
    name: "Dimash Kudaibergen",
    span: "about six octaves",
    lowMidi: 38,
    highMidi: 110,
    source: "his concert repertoire, as reviewers have documented",
    sourceHref: "https://en.wikipedia.org/wiki/Dimash_Kudaibergen",
  },
];

// ---- The downloadable result card ----

export type RangeCardAnswer = {
  lowName: string;
  highName: string;
  lowMidi: number;
  highMidi: number;
  spanSemitones: string;
  spanOctaves: string;
  voiceType: string;
  comfortLowName: string;
  comfortHighName: string;
};

const CARD_BG = "#171210";
const CARD_TEXT = "#F3EAE0";
const CARD_DIM = "#C9BBAE";
const CARD_ACCENT = "#E8A23C";
const CARD_SAGE = "#A9C6A0";

/**
 * A standalone SVG (1200×630) the visitor downloads as their result card:
 * the span set large, the counts and hedged type beneath it, the keyboard
 * span drawn from the real answer. Georgia stands in for the display face,
 * because the file must look right outside the page's webfonts.
 */
export function rangeCardSvg(answer: RangeCardAnswer): string {
  const lo = answer.lowName;
  const hi = answer.highName;
  const keys = whiteKeys(24, 108); // C1 … E8 whites behind the span band
  const keyW = 1152 / keys.length;
  const whiteIndex = (midi: number): number => {
    const i = keys.indexOf(nearestWhiteMidi(midi));
    return i < 0 ? Math.floor(keys.length / 2) : i;
  };
  const keyRects = keys
    .map((m, i) => `<rect x="${(24 + i * keyW).toFixed(1)}" y="452" width="${(keyW - 2).toFixed(1)}" height="64" rx="3" fill="#2A211B"/>`)
    .join("");
  let blackRects = "";
  for (let m = 25; m <= 107; m += 1) {
    if (!keyIsBlack(m)) continue;
    const below = keys.indexOf(nearestWhiteMidi(m - 1));
    if (below < 0) continue;
    const x = 24 + (below + 1) * keyW - keyW * 0.29;
    blackRects += `<rect x="${x.toFixed(1)}" y="452" width="${(keyW * 0.55).toFixed(1)}" height="40" rx="3" fill="#14100D"/>`;
  }
  const bandX = 24 + whiteIndex(answer.lowMidi) * keyW;
  const bandW = Math.max(keyW, (whiteIndex(answer.highMidi) - whiteIndex(answer.lowMidi) + 1) * keyW);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Vocal range ${lo} to ${hi}">
  <rect width="1200" height="630" fill="${CARD_BG}"/>
  <text x="64" y="96" font-family="Georgia,serif" font-size="30" fill="${CARD_DIM}">Your vocal range</text>
  <text x="64" y="196" font-family="Georgia,serif" font-size="96" fill="${CARD_TEXT}">${lo} – ${hi}</text>
  <text x="64" y="248" font-family="Georgia,serif" font-size="30" fill="${CARD_ACCENT}">${answer.spanSemitones} · ${answer.spanOctaves}</text>
  <text x="64" y="308" font-family="Georgia,serif" font-size="30" fill="${CARD_TEXT}">Closest by range: <tspan fill="${CARD_SAGE}">${answer.voiceType}</tspan> — a guide, not a teacher's verdict.</text>
  <text x="64" y="352" font-family="Georgia,serif" font-size="30" fill="${CARD_TEXT}">Comfortable zone: <tspan fill="${CARD_SAGE}">${answer.comfortLowName} – ${answer.comfortHighName}</tspan> (tessitura).</text>
  ${keyRects}
  ${blackRects}
  <rect x="${bandX.toFixed(1)}" y="446" width="${bandW.toFixed(1)}" height="8" rx="4" fill="${CARD_ACCENT}"/>
  <text x="64" y="566" font-family="Georgia,serif" font-size="26" fill="${CARD_DIM}">Vocal Range Test</text>
  <text x="1136" y="566" text-anchor="end" font-family="Georgia,serif" font-size="22" fill="#8A7B6E">measured in the browser — nothing was uploaded</text>
</svg>`;
}
