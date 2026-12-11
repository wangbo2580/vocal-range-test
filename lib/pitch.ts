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

// ---- The lead-voice tracker: what the recording analysis listens for ----
//
// A recording a visitor uploads usually carries accompaniment: chords whose
// partials form one harmonic stack rooted on the bass note, plus the sung
// line on top. A period-based detector (the YIN the microphone path uses)
// hears that stack as one deep bass note — the chord's common period — and
// never the melody. The upload path therefore works from the spectrum: it
// reads the frame's partial peaks and keeps the one line that clearly stands
// out from every unrelated partial (DOMINANCE_RATIO louder). Chords alone
// have partials of near-equal strength, so they read as unvoiced and are
// skipped; the singing line, 4-10x any single accompaniment partial, reads
// cleanly. For a solo voice every detected partial is a harmonic of the
// fundamental, so the lowest dominant peak is the voice itself — the same
// answer the period detector gives, without the octave errors.

const FFT_SIZE = WINDOW;
const DOMINANCE_RATIO = 2.5;
const HARMONIC_EPSILON = 0.02;

let hannCache: Float32Array | null = null;
function hannWindow(n: number): Float32Array {
  if (hannCache === null || hannCache.length !== n) {
    const win = new Float32Array(n);
    for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    hannCache = win;
  }
  return hannCache;
}

/** One windowed frame → the magnitude spectrum (radix-2 FFT, Hann window). */
function fftMagnitude(frame: Float32Array): Float32Array {
  const n = frame.length;
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  const win = hannWindow(n);
  for (let i = 0; i < n; i++) re[i] = frame[i] * win[i];
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const ur = re[i + k];
        const ui = im[i + k];
        const xr = re[i + k + half];
        const xi = im[i + k + half];
        const vr = xr * cr - xi * ci;
        const vi = xr * ci + xi * cr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + half] = ur - vr;
        im[i + k + half] = ui - vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  const mags = new Float32Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) mags[k] = Math.hypot(re[k], im[k]);
  return mags;
}

/** True when the two pitches sit within epsilon of an integer ratio (either
 * way, up to the 8th harmonic): partials of one voice, not competitors. */
function related(a: number, b: number): boolean {
  const ratio = b / a;
  const up = Math.round(ratio);
  if (up >= 1 && up <= 8 && Math.abs(ratio - up) < HARMONIC_EPSILON * up) return true;
  const down = Math.round(1 / ratio);
  return down >= 1 && down <= 8 && Math.abs(1 / ratio - down) < HARMONIC_EPSILON * down;
}

/**
 * One frame of audio → the lead voice's pitch, by spectral dominance. Reads
 * the frame's partial peaks and keeps the lowest peak that tops every peak
 * unrelated to it by DOMINANCE_RATIO; when no partial stands out (chords,
 * silence, noise), the frame is unvoiced and returns hz null.
 */
export function dominantVoiceReading(buf: Float32Array, sampleRate: number): PitchReading {
  let sum = 0;
  for (let i = 0; i < WINDOW; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / WINDOW);
  if (rms < RMS_GATE) return { hz: null, clarity: 0, rms };

  const mags = fftMagnitude(buf);
  const binHz = sampleRate / FFT_SIZE;
  const firstBin = Math.max(2, Math.floor((MIN_HZ * 0.9) / binHz));
  const lastBin = Math.min(mags.length - 2, Math.ceil((MAX_HZ * 1.1) / binHz));
  const peaks: { hz: number; mag: number }[] = [];
  let maxMag = 0;
  for (let k = firstBin; k <= lastBin; k++) {
    if (mags[k] > mags[k - 1] && mags[k] >= mags[k + 1]) {
      const denom = mags[k - 1] - 2 * mags[k] + mags[k + 1];
      const shift = denom !== 0 ? (0.5 * (mags[k - 1] - mags[k + 1])) / denom : 0;
      const hz = (k + shift) * binHz;
      if (hz >= MIN_HZ && hz <= MAX_HZ) {
        peaks.push({ hz, mag: mags[k] });
        if (mags[k] > maxMag) maxMag = mags[k];
      }
    }
  }
  const floor = maxMag * 0.02;
  let lead: { hz: number; mag: number } | null = null;
  for (const candidate of peaks) {
    if (candidate.mag < floor) continue;
    let ratio = Infinity;
    let unrelated = false;
    for (const other of peaks) {
      if (other === candidate || related(candidate.hz, other.hz)) continue;
      unrelated = true;
      ratio = Math.min(ratio, candidate.mag / Math.max(other.mag, 1e-9));
    }
    // ratio is Infinity when every peak belongs to one harmonic family — a solo
    // voice: its lowest partial is the fundamental itself.
    if (ratio >= DOMINANCE_RATIO && (lead === null || candidate.hz < lead.hz)) {
      lead = candidate;
    }
  }
  if (lead === null) return { hz: null, clarity: 0, rms };
  return { hz: lead.hz, clarity: Math.min(1, ratioFor(lead, peaks) / (DOMINANCE_RATIO + 0.5)), rms };

  function ratioFor(peak: { hz: number; mag: number }, all: { hz: number; mag: number }[]): number {
    let ratio = Infinity;
    for (const other of all) {
      if (other === peak || related(peak.hz, other.hz)) continue;
      ratio = Math.min(ratio, peak.mag / Math.max(other.mag, 1e-9));
    }
    return ratio;
  }
}

/**
 * Decode a visitor's recording and track the lead voice's sustained pitches
 * through it, on device. Yields to the event loop regularly so the progress
 * bar moves, and analyses at most `maxSeconds` of audio (the result says so
 * when capped). Unvoiced frames are skipped rather than fed in: a gap in the
 * singing never breaks a held note, only a genuinely different pitch does.
 */
export type RecordingOptions = {
  a4?: number;
  maxSeconds?: number;
  onProgress?: (fraction: number, nextStage: "read" | "track") => void;
};

/**
 * The analysis loop itself, over already-decoded samples: 1024-sample hops,
 * lead-voice readings fed to the sustain tracker, at most `maxSeconds` analysed
 * (the result says so when capped). Browser-free on purpose, so the node checks
 * run the exact path a visitor's upload takes.
 */
export async function analyseSamples(
  mono: Float32Array,
  sampleRate: number,
  options: RecordingOptions = {}
): Promise<FileAnalysis> {
  const a4 = options.a4 ?? 440;
  const maxSeconds = options.maxSeconds ?? 180;
  const limit = Math.min(mono.length, Math.floor(sampleRate * maxSeconds));
  const capped = mono.length > limit;
  const tracker = createSustainTracker();
  const hop = 1024;
  const totalFrames = Math.max(1, Math.floor((limit - WINDOW) / hop));
  let frame = 0;
  for (let w = 0; w + WINDOW <= limit; w += hop) {
    const reading = dominantVoiceReading(mono.subarray(w, w + WINDOW), sampleRate);
    if (reading.hz !== null) feedFrame(tracker, reading, a4);
    frame += 1;
    if (frame % 96 === 0) {
      options.onProgress?.(frame / totalFrames, "track");
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  options.onProgress?.(1, "track");
  return {
    lowestMidi: tracker.lowestMidi,
    highestMidi: tracker.highestMidi,
    heldCount: tracker.heldCount,
    secondsAnalysed: limit / sampleRate,
    capped,
  };
}

/**
 * Decode a visitor's recording in the tab (nothing is uploaded) and run
 * analyseSamples on it. Unvoiced frames are skipped rather than fed in: a gap
 * in the singing never breaks a held note, only a genuinely different pitch does.
 */
export async function analyseRecording(
  file: File,
  options: RecordingOptions = {}
): Promise<FileAnalysis> {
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
  const analysis = await analyseSamples(mono, sampleRate, options);
  await ctx.close().catch(() => undefined);
  return analysis;
}
