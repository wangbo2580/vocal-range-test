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

  // First local minimum, else the global minimum. The accept threshold is
  // relative to the best dip: an enveloped, tremolo-ed or noisy note raises
  // every dip — at the true period and at its multiples alike — above any fixed
  // absolute value, so a fixed 0.12 skips the true period and lets the global
  // minimum land on a subharmonic (a G5 melody reading as C2, a B5 as B4).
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
    if (chosen === -1 && v <= next && v < prev) chosen = tau;
  }
  if (best < 0 || bestVal > 0.5) return { hz: null, clarity: 0, rms };
  const accept = Math.max(0.2, bestVal * 1.2);
  let tau = chosen !== -1 && cmnd[chosen] <= accept ? chosen : best;
  // Anti-subharmonic guard: the cumulative mean can grade a dip at k× the true
  // period below the true one. Walk down the period ladder while a genuinely
  // shorter period has a dip; a signal whose period is really longer has no dip
  // at the shorter lags, so this cannot drag a true pitch off its period.
  const cmndAt = (t: number) => {
    let v = cmnd[t];
    if (t > tauMin + 1 && cmnd[t - 1] < v) v = cmnd[t - 1];
    if (t < tauMax && cmnd[t + 1] < v) v = cmnd[t + 1];
    return v;
  };
  for (let k = 2; k <= 12; k++) {
    const cand = Math.round(tau / k);
    if (cand <= tauMin + 1) break;
    const v = cmndAt(cand);
    if (v < 0.35 && v < 2 * cmndAt(tau)) tau = cand;
    else break;
  }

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
  /** The decoded clip, kept so the result bay can play it back. */
  buffer: AudioBuffer | null;
  /** The decoded samples, so the result bay can build a playable WAV where WebAudio is missing. */
  clip: { sampleRate: number; channels: Float32Array[] } | null;
};

/** A decoded recording in plain sample form, with an AudioBuffer when one could be made. */
type DecodedAudio = {
  sampleRate: number;
  length: number;
  channels: Float32Array[];
  buffer: AudioBuffer | null;
};

function bufferChannels(buffer: AudioBuffer): Float32Array[] {
  const out: Float32Array[] = [];
  for (let c = 0; c < buffer.numberOfChannels; c += 1) out.push(buffer.getChannelData(c));
  return out;
}

function fromBuffer(buffer: AudioBuffer): DecodedAudio {
  return { sampleRate: buffer.sampleRate, length: buffer.length, channels: bufferChannels(buffer), buffer };
}

export class DecodeError extends Error {}

/**
 * Decode a visitor's recording and track sustained pitches through it, on
 * device. Yields to the event loop regularly so the progress bar moves, and
 * analyses at most `maxSeconds` of audio (the result says so when capped).
 */
/** Strip a leading ID3v2 tag: large tag frames trip some WebKit MP3 decoders. Returns null when there is none. */
function stripId3(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return null;
  const size =
    ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
  const start = 10 + size;
  if (start <= 10 || start >= bytes.length) return null;
  return bytes.subarray(start);
}

async function decodeRecording(raw: ArrayBuffer, ctx: BaseAudioContext | null): Promise<DecodedAudio> {
  // 1) the browser's own decoder (WAV, MP3, M4A, OGG, FLAC where supported).
  if (ctx) {
    try {
      return fromBuffer(await ctx.decodeAudioData(raw.slice(0)));
    } catch {
      // fall through
    }
    // 2) the same decoder without a leading ID3v2 tag.
    const stripped = stripId3(new Uint8Array(raw));
    if (stripped) {
      try {
        return fromBuffer(await ctx.decodeAudioData(stripped.slice().buffer as ArrayBuffer));
      } catch {
        // fall through
      }
    }
  }
  // 3) a plain PCM WAV parsed by hand — exact, and it keeps the MP3 decoder
  // from ever chewing on a WAV container (its wasm decoder reports garbage
  // "success" on one). No WebAudio needed either.
  const wav = parseWav(new Uint8Array(raw));
  if (wav) {
    if (ctx) {
      const buffer = ctx.createBuffer(wav.channels.length, wav.samplesDecoded, wav.sampleRate);
      for (let c = 0; c < wav.channels.length && c < buffer.numberOfChannels; c++) {
        buffer.copyToChannel(new Float32Array(wav.channels[c]), c);
      }
      return { sampleRate: buffer.sampleRate, length: buffer.length, channels: bufferChannels(buffer), buffer };
    }
    return { sampleRate: wav.sampleRate, length: wav.samplesDecoded, channels: wav.channels, buffer: null };
  }
  // 4) software MP3 decode (mpg123, WASM) — works with or without WebAudio.
  const mp3 = await decodeMp3(new Uint8Array(raw));
  if (mp3 && mp3.samplesDecoded > 0 && mp3.sampleRate > 0) {
    if (ctx) {
      const buffer = ctx.createBuffer(mp3.channels.length, mp3.samplesDecoded, mp3.sampleRate);
      for (let c = 0; c < mp3.channels.length && c < buffer.numberOfChannels; c++) {
        buffer.copyToChannel(new Float32Array(mp3.channels[c]), c);
      }
      return { sampleRate: buffer.sampleRate, length: buffer.length, channels: bufferChannels(buffer), buffer };
    }
    return { sampleRate: mp3.sampleRate, length: mp3.samplesDecoded, channels: mp3.channels, buffer: null };
  }
  throw new DecodeError("decode");
}

/** Parse a plain PCM WAV (16/24/32-bit int, 32-bit float, mono or stereo) without WebAudio. */
function parseWav(bytes: Uint8Array): { channels: Float32Array[]; samplesDecoded: number; sampleRate: number } | null {
  try {
    if (bytes.length < 44) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
    let off = 12;
    let format = -1;
    let channels = 0;
    let sampleRate = 0;
    let bits = 0;
    let dataStart = -1;
    let dataLen = 0;
    while (off + 8 <= bytes.length) {
      const id = tag(off);
      const size = view.getUint32(off + 4, true);
      const body = off + 8;
      if (id === "fmt " && size >= 16) {
        format = view.getUint16(body, true);
        channels = view.getUint16(body + 2, true);
        sampleRate = view.getUint32(body + 4, true);
        bits = view.getUint16(body + 14, true);
      } else if (id === "data") {
        dataStart = body;
        dataLen = Math.min(size, bytes.length - body);
      }
      off = body + size + (size % 2);
    }
    if (format !== 1 && format !== 3 && format !== 0xfffe) return null;
    if (!channels || !sampleRate || dataStart < 0 || bits % 8 !== 0) return null;
    const frameBytes = (bits / 8) * channels;
    const frames = Math.floor(dataLen / frameBytes);
    if (frames <= 0) return null;
    const out: Float32Array[] = [];
    for (let c = 0; c < Math.min(channels, 2); c += 1) out.push(new Float32Array(frames));
    for (let f = 0; f < frames; f += 1) {
      for (let c = 0; c < out.length; c += 1) {
        const p = dataStart + f * frameBytes + c * (bits / 8);
        let v: number;
        if (bits === 16) v = view.getInt16(p, true) / 32768;
        else if (bits === 24) {
          let iv = (bytes[p + 2] << 16) | (bytes[p + 1] << 8) | bytes[p];
          if (iv & 0x800000) iv = (iv | 0xff000000) | 0;
          v = iv / 8388608;
        } else if (bits === 32 && format === 3) v = view.getFloat32(p, true);
        else if (bits === 32) v = view.getInt32(p, true) / 2147483648;
        else return null;
        out[c][f] = v;
      }
    }
    return { channels: out, samplesDecoded: frames, sampleRate };
  } catch {
    return null;
  }
}

/** Encode the decoded samples as a 16-bit PCM WAV Blob — playback where WebAudio is missing. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const chans = Math.max(1, Math.min(channels.length, 2));
  const frames = channels[0]?.length ?? 0;
  const frameBytes = 2 * chans;
  const dataBytes = frames * frameBytes;
  const view = new DataView(new ArrayBuffer(44 + dataBytes));
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  str(8, "WAVE");
  str(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, chans, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * frameBytes, true);
  view.setUint16(32, frameBytes, true);
  view.setUint16(34, 16, true);
  str(36, "data");
  view.setUint32(40, dataBytes, true);
  let off = 44;
  for (let f = 0; f < frames; f += 1) {
    for (let c = 0; c < chans; c += 1) {
      const s = Math.max(-1, Math.min(1, channels[c]?.[f] ?? 0));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

async function decodeMp3(
  bytes: Uint8Array
): Promise<{ channels: Float32Array[]; samplesDecoded: number; sampleRate: number } | null> {
  try {
    // The bundler resolves the specifier to src/MPEGDecoder.js, which
    // default-exports the class (the package index re-exports it by name).
    const mod = (await import("mpg123-decoder")) as typeof import("mpg123-decoder") & {
      default?: typeof import("mpg123-decoder")["MPEGDecoder"];
    };
    const MPEGDecoder = mod.MPEGDecoder ?? mod.default;
    const decoder = new MPEGDecoder();
    await decoder.ready;
    try {
      const out = decoder.decode(bytes);
      if (!out.samplesDecoded || !out.sampleRate || !out.channelData?.length) return null;
      return { channels: out.channelData as Float32Array[], samplesDecoded: out.samplesDecoded, sampleRate: out.sampleRate };
    } finally {
      decoder.free();
    }
  } catch {
    return null;
  }
}

export async function analyseRecording(
  file: File,
  options: { a4?: number; maxSeconds?: number; onProgress?: (fraction: number, nextStage: "read" | "track") => void } = {}
): Promise<FileAnalysis> {
  const a4 = options.a4 ?? 440;
  const maxSeconds = options.maxSeconds ?? 180;
  options.onProgress?.(0, "read");
  // WebAudio is optional: a browser without it still decodes through the software paths.
  const AudioCtor: typeof AudioContext | undefined =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  const ctx = typeof AudioCtor === "function" ? new AudioCtor() : null;
  let audio: DecodedAudio;
  try {
    audio = await decodeRecording(await file.arrayBuffer(), ctx);
  } catch {
    await ctx?.close().catch(() => undefined);
    throw new DecodeError("decode");
  }
  const sampleRate = audio.sampleRate;
  const mono = new Float32Array(audio.length);
  const channels = Math.min(audio.channels.length, 2);
  for (let c = 0; c < channels; c++) {
    const data = audio.channels[c];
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
  await ctx?.close().catch(() => undefined);
  return {
    lowestMidi: tracker.lowestMidi,
    highestMidi: tracker.highestMidi,
    heldCount: tracker.heldCount,
    secondsAnalysed: limit / sampleRate,
    capped,
    buffer: audio.buffer,
    clip: { sampleRate, channels: audio.channels },
  };
}
