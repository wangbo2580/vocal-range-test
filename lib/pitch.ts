// Pitch detection for the site's on-device tools: a YIN-class difference-function
// detector (the McLeod-class method the pricing contract names) plus the sustain
// tracker that both the microphone test and the file analysis share. Nothing here
// touches the network; every buffer stays in the visitor's tab.

export const MIN_HZ = 65; // about C2
export const MAX_HZ = 1100; // well above the highest sung note
export const RMS_GATE = 0.012;
const WINDOW = 2048;

export type PitchReading = { hz: number | null; clarity: number; rms: number };

/**
 * One frame of audio → a pitch in Hz, using the YIN difference function with a
 * cumulative mean normalisation and an absolute threshold of 0.12, refined by
 * parabolic interpolation. Returns hz null when the frame is silent or unclear.
 */
export function detectPitch(buf: Float32Array, sampleRate: number): PitchReading {
  let sum = 0;
  for (let i = 0; i < WINDOW; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / WINDOW);
  if (rms < RMS_GATE) return { hz: null, clarity: 0, rms };

  const half = Math.floor(WINDOW / 2);
  const tauMax = Math.min(half, Math.floor(sampleRate / MIN_HZ));
  const tauMin = Math.max(2, Math.floor(sampleRate / MAX_HZ));
  const diff = new Float32Array(tauMax + 1);
  for (let tau = tauMin; tau <= tauMax; tau++) {
    let d = 0;
    for (let i = 0; i < half; i++) {
      const delta = buf[i] - buf[i + tau];
      d += delta * delta;
    }
    diff[tau] = d;
  }

  // Cumulative mean normalised difference.
  const cmnd = new Float32Array(tauMax + 1);
  cmnd[tauMin] = 1;
  let running = 0;
  for (let tau = tauMin + 1; tau <= tauMax; tau++) {
    running += diff[tau];
    cmnd[tau] = (diff[tau] * (tau - tauMin)) / (running || 1);
  }

  // First local minimum under the absolute threshold; else the global minimum.
  let chosen = -1;
  let best = -1;
  let bestVal = Infinity;
  for (let tau = tauMin + 1; tau <= tauMax; tau++) {
    const v = cmnd[tau];
    const prev = cmnd[tau - 1];
    const next = tau < tauMax ? cmnd[tau + 1] : Infinity;
    if (v < bestVal) {
      bestVal = v;
      best = tau;
    }
    if (chosen === -1 && v < 0.12 && v <= next && v < prev) chosen = tau;
  }
  if (best < 0 || bestVal > 0.5) return { hz: null, clarity: 0, rms };
  const tau = chosen !== -1 ? chosen : best;

  // Parabolic refinement around the chosen dip.
  const x0 = tau > tauMin ? cmnd[tau - 1] : cmnd[tau];
  const x2 = tau < tauMax ? cmnd[tau + 1] : cmnd[tau];
  const denom = 2 * (2 * cmnd[tau] - x0 - x2);
  const shift = denom !== 0 ? (x2 - x0) / denom : 0;
  const hz = sampleRate / (tau + shift);
  if (hz < MIN_HZ || hz > MAX_HZ) return { hz: null, clarity: 0, rms };
  return { hz, clarity: 1 - bestVal, rms };
}

/** Hz → the fractional MIDI number for a tuning reference of `a4` Hz (default 440). */
export function freqToMidi(hz: number, a4 = 440): number {
  return 69 + 12 * Math.log2(hz / a4);
}

// ---- The sustain tracker: what turns frames into "notes you held" ----

export type SustainTracker = {
  lowestMidi: number | null;
  highestMidi: number | null;
  heldCount: number;
  lastHeldMidi: number | null;
  currentMidi: number | null;
  currentHz: number | null;
  /** The window of recent readings feeding the current held note. */
  recent: number[];
};

export function createSustainTracker(): SustainTracker {
  return { lowestMidi: null, highestMidi: null, heldCount: 0, lastHeldMidi: null, currentMidi: null, currentHz: null, recent: [] };
}

const HOLD_FRAMES = 8; // about 370 ms of agreement at a 46 ms hop
const HOLD_TOLERANCE = 0.6; // semitones of wobble allowed inside one held note
const CLARITY_FLOOR = 0.55;

/**
 * Feed one reading into the tracker. A note is "held" once HOLD_FRAMES recent
 * readings agree within tolerance; the held note is their median, and a new
 * held note is recorded when it sits at least a semitone from the previous one.
 * Extremes update only from held notes, so passing wobbles never set the range.
 */
export function feedFrame(state: SustainTracker, reading: PitchReading, a4 = 440): void {
  const midi = reading.hz !== null && reading.clarity >= CLARITY_FLOOR ? freqToMidi(reading.hz, a4) : null;
  state.currentMidi = midi;
  state.currentHz = reading.hz;
  if (midi === null) {
    state.recent.length = 0;
    return;
  }
  state.recent.push(midi);
  if (state.recent.length > HOLD_FRAMES) state.recent.shift();
  if (state.recent.length < HOLD_FRAMES) return;
  const sorted = [...state.recent].sort((x, y) => x - y);
  const median = sorted[Math.floor(HOLD_FRAMES / 2)];
  for (const m of state.recent) {
    if (Math.abs(m - median) > HOLD_TOLERANCE) return;
  }
  const note = Math.round(median);
  if (state.lastHeldMidi !== null && Math.abs(note - state.lastHeldMidi) < 1) {
    state.recent.length = 0;
    return;
  }
  state.lastHeldMidi = note;
  state.heldCount += 1;
  if (state.lowestMidi === null || note < state.lowestMidi) state.lowestMidi = note;
  if (state.highestMidi === null || note > state.highestMidi) state.highestMidi = note;
  state.recent.length = 0;
}

export function resetSustain(state: SustainTracker): void {
  state.lowestMidi = null;
  state.highestMidi = null;
  state.heldCount = 0;
  state.lastHeldMidi = null;
  state.currentMidi = null;
  state.currentHz = null;
  state.recent.length = 0;
}

// ---- Recording analysis: the upload path (P26's alternative input) ----

export type FileAnalysis = {
  lowestMidi: number | null;
  highestMidi: number | null;
  heldCount: number;
  secondsAnalysed: number;
  capped: boolean;
};

export class DecodeError extends Error {}

/**
 * Decode a visitor's recording and track sustained pitches through it, on
 * device. Yields to the event loop regularly so the progress bar moves, and
 * analyses at most `maxSeconds` of audio (the result says so when capped).
 */
export async function analyseRecording(
  file: File,
  options: { a4?: number; maxSeconds?: number; onProgress?: (fraction: number, nextStage: "read" | "track") => void } = {}
): Promise<FileAnalysis> {
  const a4 = options.a4 ?? 440;
  const maxSeconds = options.maxSeconds ?? 180;
  let AudioCtor: typeof AudioContext;
  try {
    AudioCtor = window.AudioContext;
  } catch {
    throw new DecodeError("unsupported");
  }
  const ctx = new AudioCtor();
  let audio: AudioBuffer;
  try {
    const bytes = await file.arrayBuffer();
    audio = await ctx.decodeAudioData(bytes);
  } catch {
    await ctx.close().catch(() => undefined);
    throw new DecodeError("decode");
  }
  const sampleRate = audio.sampleRate;
  const mono = new Float32Array(audio.length);
  const channels = Math.min(audio.numberOfChannels, 2);
  for (let c = 0; c < channels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < audio.length; i++) mono[i] += data[i] / channels;
  }
  const limit = Math.min(audio.length, Math.floor(sampleRate * maxSeconds));
  const capped = audio.length > limit;
  const tracker = createSustainTracker();
  const hop = 1024;
  const totalFrames = Math.max(1, Math.floor((limit - WINDOW) / hop));
  let frame = 0;
  for (let w = 0; w + WINDOW <= limit; w += hop) {
    const reading = detectPitch(mono.subarray(w, w + WINDOW), sampleRate);
    feedFrame(tracker, reading, a4);
    frame += 1;
    if (frame % 96 === 0) {
      options.onProgress?.(frame / totalFrames, "track");
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  options.onProgress?.(1, "track");
  await ctx.close().catch(() => undefined);
  return {
    lowestMidi: tracker.lowestMidi,
    highestMidi: tracker.highestMidi,
    heldCount: tracker.heldCount,
    secondsAnalysed: limit / sampleRate,
    capped,
  };
}
