// The vocal range engine shared by both tools (the mic/upload test on / and
// the calculator on /vocal-range-calculator/): note parsing, semitone math,
// the voice-type classifier and the readable result strings. Pure functions,
// no DOM, so the browser tools and the node checks import the same code and
// QA's acceptance answers and the site's checks can never drift apart.
//
// Voice-type windows are the site's canonical reference table (shown on the
// home and guide pages, from Wikipedia's vocal range overview): soprano
// C4–C6, mezzo-soprano A3–A5, contralto F3–F5, tenor C3–A4, baritone
// G2–G4, bass E2–E4. The classifier picks the type whose window the singer's
// one window it names the closest fit, and it is always presented as a hedge
// ("a guide, not a teacher's verdict"), never as a verdict.

export type VoiceWindow = {
  id: string;
  label: string;
  /** Lowest typical note, as a MIDI number (C4 = 60). */
  lo: number;
  /** Highest typical note, as a MIDI number (C4 = 60). */
  hi: number;
};

export const VOICE_WINDOWS: readonly VoiceWindow[] = [
  { id: "soprano", label: "Soprano", lo: 60, hi: 84 },
  { id: "mezzo-soprano", label: "Mezzo-soprano", lo: 57, hi: 81 },
  { id: "contralto", label: "Contralto", lo: 53, hi: 77 },
  { id: "tenor", label: "Tenor", lo: 48, hi: 69 },
  { id: "baritone", label: "Baritone", lo: 43, hi: 67 },
  { id: "bass", label: "Bass", lo: 40, hi: 64 },
];

/**
 * Where each type's flip points (passaggi) usually sit, after Richard
 * Miller's passaggio tables (soprano E♭4/F♯5, mezzo-soprano E4/E5,
 * contralto A4/D5, tenor D4/G4, baritone B3/E4, bass A♭3/D♭4). Shown only
 * as a hedged hint beside the estimate: they move with technique, so they
 * are landmarks, not a measurement of this singer's voice.
 */
export const PASSAGGI: Record<string, { primo: string; secondo: string }> = {
  Soprano: { primo: "Eb4", secondo: "F#5" },
  "Mezzo-soprano": { primo: "E4", secondo: "E5" },
  Contralto: { primo: "A4", secondo: "D5" },
  Tenor: { primo: "D4", secondo: "G4" },
  Baritone: { primo: "B3", secondo: "E4" },
  Bass: { primo: "Ab3", secondo: "Db4" },
};

const LETTER_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

/** "C4", "f#3", "Bb2", "A♭3", "G♯4", "F sharp 3" → MIDI number; null when it is not a note name. */
export function parseNote(raw: string): number | null {
  const text = raw.trim().replace(/\s+/g, " ");
  const match = text.match(/^([A-Ga-g])\s*(♯♯|##|#|♯|bb|♭♭|b|♭|sharp|flat|sharp sharp|flat flat)?\s*(-?\d+)$/i);
  if (!match) return null;
  const letter = match[1].toUpperCase();
  const accidental = (match[2] ?? "").toLowerCase().replace(/\s+/g, " ");
  const octave = Number(match[3]);
  if (!Number.isInteger(octave) || octave < -1 || octave > 10) return null;
  let offset = LETTER_SEMITONES[letter];
  if (accidental === "#" || accidental === "♯" || accidental === "s" || accidental === "sharp") offset += 1;
  else if (accidental === "##" || accidental === "♯♯" || accidental === "sharp sharp") offset += 2;
  else if (accidental === "b" || accidental === "♭" || accidental === "f" || accidental === "flat") offset -= 1;
  else if (accidental === "bb" || accidental === "♭♭" || accidental === "flat flat") offset -= 2;
  else if (accidental !== "") return null;
  return (octave + 1) * 12 + offset;
}

/** MIDI number → note name ("C4", "F#3"); ASCII sharps, so no glyph gaps. */
export function noteName(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[pc]}${octave}`;
}

/** A MIDI number from a frequency, at the given A4 tuning (default 440 Hz). */
export function midiFromHz(hz: number, a4 = 440): number {
  return 69 + 12 * Math.log2(hz / a4);
}

/** The span line: "19 semitones". */
export function semitonesPhrase(span: number): string {
  return `${span} ${span === 1 ? "semitone" : "semitones"}`;
}

/** The octave line: "about 1.6 octaves"; whole octaves say "exactly". */
export function octavesPhrase(span: number): string {
  const octaves = span / 12;
  if (Number.isInteger(octaves)) {
    return `exactly ${octaves} ${octaves === 1 ? "octave" : "octaves"}`;
  }
  return `about ${octaves.toFixed(1)} octaves`;
}

export type ComfortZone = { lo: number; hi: number };

/**
 * The comfortable zone (tessitura): the middle 80% of the span, snapped to
 * note names and kept inside the range. A 19-semitone C3–G4 range gives
 * D3–F4; a 22-semitone G2–F4 range gives about A2–D4.
 */
export function comfortZone(lowMidi: number, highMidi: number): ComfortZone {
  const span = highMidi - lowMidi;
  const center = (lowMidi + highMidi) / 2;
  const lo = Math.max(lowMidi, Math.round(center - span * 0.4));
  const hi = Math.min(highMidi, Math.floor(center + span * 0.4));
  return { lo: Math.min(lo, hi), hi };
}

/**
 * The voice-type estimate. Picks the types whose window the range fits; when
 * several fit, the tie-breaks are, in order:
 *   1. the bass label needs a genuinely low floor: a range starting above
 *      B2 names baritone, the closest fit above it;
 *   2. a range riding one boundary of a window counts for that window — the
 *      ceiling it just reaches when the range centres below middle C, the
 *      floor it starts on when it centres at middle C or above;
 *   3. otherwise the window the range sits most centrally in.
 * When no window contains the range, the best partial fit wins.
 */
export function classifyVoice(lowMidi: number, highMidi: number): string {
  const span = Math.max(1, highMidi - lowMidi);
  const center = (lowMidi + highMidi) / 2;
  const containment = (w: VoiceWindow) => {
    const overlap = Math.min(highMidi, w.hi) - Math.max(lowMidi, w.lo);
    return Math.max(0, overlap) / span;
  };
  let candidates = VOICE_WINDOWS.filter((w) => lowMidi >= w.lo && highMidi <= w.hi);
  if (candidates.length === 0) {
    const best = Math.max(...VOICE_WINDOWS.map(containment));
    candidates = VOICE_WINDOWS.filter((w) => containment(w) === best);
    candidates = candidates.slice().sort((a, b) => {
      const da = Math.abs(center - (a.lo + a.hi) / 2);
      const db = Math.abs(center - (b.lo + b.hi) / 2);
      return da - db;
    });
    return candidates[0].label;
  }
  // The bass label needs the low floor: above B2 the estimate names baritone.
  candidates = candidates.filter((w) => w.id !== "bass" || lowMidi <= 44);
  if (candidates.length === 1) return candidates[0].label;
  const touchCeiling = candidates.filter((w) => highMidi === w.hi);
  const touchFloor = candidates.filter((w) => lowMidi === w.lo);
  const preferred = center < 60
    ? (touchCeiling.length ? touchCeiling : touchFloor)
    : (touchFloor.length ? touchFloor : touchCeiling);
  const pool = preferred.length ? preferred : candidates;
  if (pool.length === 1) return pool[0].label;
  const centred = pool
    .slice()
    .sort((a, b) => Math.abs((lowMidi - a.lo) - (a.hi - highMidi)) - Math.abs((lowMidi - b.lo) - (b.hi - highMidi)));
  return centred[0].label;
}

export type RangeAnswer = {
  lowMidi: number;
  highMidi: number;
  lowName: string;
  highName: string;
  /** "19 semitones" */
  spanSemitones: string;
  /** "about 1.6 octaves" */
  spanOctaves: string;
  /** "Baritone" */
  voiceType: string;
  comfortLowName: string;
  comfortHighName: string;
  /** The type's usual flip points ("D4"/"G4"), or null when no table row matches. */
  passaggio: { primo: string; secondo: string } | null;
};

/** The full answer for a valid lowest/highest pair. */
export function analyseRange(lowMidi: number, highMidi: number): RangeAnswer {
  const span = highMidi - lowMidi;
  const zone = comfortZone(lowMidi, highMidi);
  const voiceType = classifyVoice(lowMidi, highMidi);
  const passaggi = PASSAGGI[voiceType] ?? null;
  return {
    lowMidi,
    highMidi,
    lowName: noteName(lowMidi),
    highName: noteName(highMidi),
    spanSemitones: semitonesPhrase(span),
    spanOctaves: octavesPhrase(span),
    voiceType: classifyVoice(lowMidi, highMidi),
    comfortLowName: noteName(zone.lo),
    comfortHighName: noteName(zone.hi),
    passaggio: passaggi ? { primo: passaggi.primo, secondo: passaggi.secondo } : null,
  };
}

export type RangeInputOutcome =
  | { ok: true; answer: RangeAnswer }
  | { ok: false; error: "invalid_low" | "invalid_high" | "inverted"; badRaw?: string };

/** Validate the two typed notes and produce the answer, or a typed error. */
export function computeFromNotes(lowRaw: string, highRaw: string): RangeInputOutcome {
  const low = parseNote(lowRaw);
  if (low === null) return { ok: false, error: "invalid_low", badRaw: lowRaw.trim() };
  const high = parseNote(highRaw);
  if (high === null) return { ok: false, error: "invalid_high", badRaw: highRaw.trim() };
  if (high <= low) return { ok: false, error: "inverted" };
  return { ok: true, answer: analyseRange(low, high) };
}
