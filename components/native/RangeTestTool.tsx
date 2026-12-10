"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { track } from "@/lib/telemetry";
import type { UiStrings } from "@/lib/ui-strings";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const BLACK = new Set([1, 3, 6, 8, 10]);
const RULER_CELLS = 32; // decorative ruler, C2 upward
const HOLD_MS = 150;
const QUIET_MS = 1500;

export function midiToName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export function nameToMidi(name: string): number {
  const match = /^([A-G])(#?)(-?\d+)$/.exec(name.trim());
  if (!match) return NaN;
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  return base[match[1]] + (match[2] ? 1 : 0) + (Number(match[3]) + 1) * 12;
}

const LOW_OPTIONS = ["C2", "E2", "G2", "B2", "D3", "G3", "B3", "D4", "F4", "G4", "A4", "C6"];
const HIGH_OPTIONS = LOW_OPTIONS;

type VoiceBand = { name: string; lo: number; hi: number };
const VOICE_BANDS: VoiceBand[] = [
  { name: "Soprano", lo: 60, hi: 81 },
  { name: "Mezzo-soprano", lo: 57, hi: 81 },
  { name: "Alto", lo: 53, hi: 74 },
  { name: "Tenor", lo: 48, hi: 69 },
  { name: "Baritone", lo: 45, hi: 65 },
  { name: "Bass", lo: 40, hi: 64 },
];

export function closestVoiceType(lo: number, hi: number): VoiceBand {
  let best = VOICE_BANDS[0];
  let bestScore = -1;
  for (const band of VOICE_BANDS) {
    const overlap = Math.min(hi, band.hi) - Math.max(lo, band.lo);
    const score = Math.max(0, overlap) / (band.hi - band.lo);
    if (score > bestScore) {
      bestScore = score;
      best = band;
    }
  }
  return best;
}

type Phase = "empty" | "listening" | "working" | "result" | "error";
type Mode = "mic" | "notes";
type Live = { midi: number; hz: number } | null;

// The decorative ruler: one cell per semitone from C2, black keys shorter.
const RULER: { black: boolean }[] = Array.from({ length: RULER_CELLS }, (_, i) => ({
  black: BLACK.has((36 + i) % 12),
}));

function cellIndex(midi: number): number {
  const raw = Math.round(midi) - 36;
  const clamped = Math.max(0, Math.min(RULER_CELLS - 1, raw));
  if (!RULER[clamped].black) return clamped;
  return clamped > 0 && !RULER[clamped - 1].black ? clamped - 1 : clamped + 1;
}

export default function RangeTestTool({ strings: t }: { strings: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("empty");
  const [mode, setMode] = useState<Mode>("mic");
  const [live, setLive] = useState<Live>(null);
  const [result, setResult] = useState<{ lo: number; hi: number } | null>(null);
  const [held, setHeld] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [loSel, setLoSel] = useState("");
  const [hiSel, setHiSel] = useState("");
  const [playing, setPlaying] = useState<"lo" | "hi" | null>(null);
  const [recName, setRecName] = useState("");

  const audioRef = useRef<{ ctx: AudioContext; stream?: MediaStream; raf: number } | null>(null);
  const heldRef = useRef<Set<number>>(new Set());
  const fileRef = useRef<File | null>(null);
  const finishRef = useRef<() => void>(() => {});
  const toneRef = useRef<{ ctx: AudioContext; osc: OscillatorNode } | null>(null);

  const stopAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      cancelAnimationFrame(audio.raf);
      audio.stream?.getTracks().forEach((track) => track.stop());
      void audio.ctx.close();
      audioRef.current = null;
    }
    setLive(null);
  }, []);

  useEffect(() => stopAudio, [stopAudio]);

  const stopTone = useCallback(() => {
    const tone = toneRef.current;
    if (tone) {
      try {
        tone.osc.stop();
        void tone.ctx.close();
      } catch {
        /* already stopped */
      }
      toneRef.current = null;
    }
    setPlaying(null);
  }, []);

  const playNote = useCallback(
    (which: "lo" | "hi") => {
      if (!result) return;
      if (playing === which) {
        stopTone();
        return;
      }
      stopTone();
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const midi = which === "lo" ? result.lo : result.hi;
      osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      osc.type = "sine";
      gain.gain.value = 0.18;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      toneRef.current = { ctx, osc };
      setPlaying(which);
      window.setTimeout(() => {
        if (toneRef.current?.osc === osc) stopTone();
      }, 2500);
    },
    [playing, result, stopTone],
  );

  const detectPitch = useCallback((buf: Float32Array, sampleRate: number): number => {
    let rms = 0;
    for (let i = 0; i < buf.length; i += 1) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / buf.length);
    if (rms < 0.01) return -1;
    const size = buf.length;
    const c = new Float32Array(size).fill(0);
    for (let lag = 0; lag < size; lag += 1) {
      for (let i = 0; i < size - lag; i += 1) c[lag] += buf[i] * buf[i + lag];
    }
    let d = 0;
    while (d < size && c[d] > c[0] / 2) d += 1;
    let peak = -1;
    for (let lag = Math.max(1, d); lag < size / 2; lag += 1) {
      if (c[lag] > 0 && c[lag] > c[lag - 1] && c[lag] >= c[lag + 1]) {
        if (peak === -1 || c[lag] > c[peak]) peak = lag;
      }
    }
    if (peak <= 0) return -1;
    const y1 = c[peak - 1];
    const y2 = c[peak];
    const y3 = c[peak + 1] ?? y2;
    const denom = 2 * (2 * y2 - y3 - y1);
    const shift = denom !== 0 ? (y3 - y1) / denom : 0;
    const freq = sampleRate / (peak + shift);
    if (freq < 60 || freq > 1600) return -1;
    return 69 + 12 * Math.log2(freq / 440);
  }, []);

  const finish = useCallback(
    (auto = false) => {
      stopAudio();
      const notes = [...heldRef.current].sort((a, b) => a - b);
      if (notes.length < 1) {
        setPhase("empty");
        setMessage(`${t.noNoteTitle} ${t.noNote}`);
        return;
      }
      track("task_complete", { mode: "mic" });
      setResult({ lo: notes[0], hi: notes[notes.length - 1] });
      setPhase("result");
      setMessage(auto && notes.length === 1 ? t.oneNoteHint : "");
    },
    [stopAudio, t],
  );
  finishRef.current = finish;

  // The no-microphone path: the same detector over windows of a decoded
  // recording, accumulating held time per note exactly as live frames do.
  const analyzeRecording = useCallback(
    async (file: File) => {
      setMessage("");
      setProgress(0);
      setPhase("working");
      heldRef.current = new Set();
      setHeld([]);
      let ctx: AudioContext | null = null;
      try {
        const bytes = await file.arrayBuffer();
        ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(bytes);
        const data = decoded.getChannelData(0);
        const rate = decoded.sampleRate;
        // Pitch detection works fine at ~8 kHz; decimating there first keeps
        // the per-window autocorrelation cheap enough that a whole song's
        // recording analyzes in seconds and the page stays responsive (the
        // progress bar paints, the controls keep answering).
        const step = Math.max(1, Math.round(rate / 8000));
        const dsLen = Math.floor(data.length / step);
        const ds = new Float32Array(dsLen);
        for (let i = 0; i < dsLen; i += 1) {
          let sum = 0;
          for (let j = 0; j < step; j += 1) sum += data[i * step + j];
          ds[i] = sum / step;
        }
        const dsRate = rate / step;
        const win = 512;
        const hopMs = 25;
        const hop = Math.max(1, Math.round((dsRate * hopMs) / 1000));
        const holdMs = new Map<number, number>();
        const windows = Math.max(1, Math.floor((dsLen - win) / hop));
        let done = 0;
        for (let start = 0; start + win <= dsLen; start += hop) {
          const midi = detectPitch(ds.subarray(start, start + win), dsRate);
          done += 1;
          if (done % 32 === 0) {
            setProgress(Math.min(96, Math.round((done / windows) * 96)));
            // Yield so the progress bar paints and the controls keep answering.
            await new Promise((r) => setTimeout(r, 0));
          }
          if (midi < 0) continue;
          // Reject windows that straddle a note change or a silence edge:
          // their autocorrelation peaks at a spurious low frequency, which
          // read as phantom low notes. Both halves must agree.
          const half = win / 2;
          const m1 = detectPitch(ds.subarray(start, start + half), dsRate);
          const m2 = detectPitch(ds.subarray(start + half, start + win), dsRate);
          if (m1 < 0 || m2 < 0 || Math.abs(m1 - m2) > 0.6) continue;
          const rounded = Math.round(midi);
          setLive({ midi: rounded, hz: 440 * Math.pow(2, (rounded - 69) / 12) });
          const total = (holdMs.get(rounded) ?? 0) + hopMs;
          holdMs.set(rounded, total);
          if (total >= HOLD_MS && !heldRef.current.has(rounded)) {
            heldRef.current.add(rounded);
            setHeld([...heldRef.current].sort((a, b) => a - b));
          }
        }
        await ctx.close();
        ctx = null;
        const notes = [...heldRef.current].sort((a, b) => a - b);
        setProgress(null);
        setLive(null);
        if (notes.length < 1) {
          setPhase("empty");
          setMessage(`${t.noResultUploadTitle} ${t.noResultUpload}`);
          return;
        }
        track("task_complete", { mode: "file" });
        setResult({ lo: notes[0], hi: notes[notes.length - 1] });
        setPhase("result");
        setMessage("");
      } catch {
        if (ctx) void ctx.close();
        setProgress(null);
        setPhase("error");
        setMessage(`${t.badFileTitle} ${t.badFile}`);
      }
    },
    [detectPitch, t],
  );

  const startTest = useCallback(async () => {
    setMessage("");
    setHeld([]);
    setResult(null);
    heldRef.current = new Set();
    const picked = fileRef.current;
    if (picked) {
      track("task_start", { mode: "file" });
      void analyzeRecording(picked);
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch {
      setPhase("error");
      setMessage(`${t.micDeniedTitle} ${t.micDenied}`);
      return;
    }
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const startedAt = performance.now();
    const holdMs = new Map<number, number>();
    let lastTick = startedAt;
    let lastNew = startedAt;
    const tick = () => {
      const audio = audioRef.current;
      if (!audio) return;
      const now = performance.now();
      const dt = Math.min(now - lastTick, 200);
      lastTick = now;
      analyser.getFloatTimeDomainData(buf);
      const midi = detectPitch(buf, ctx.sampleRate);
      if (midi >= 0) {
        const rounded = Math.round(midi);
        setLive({ midi: rounded, hz: 440 * Math.pow(2, (rounded - 69) / 12) });
        const total = (holdMs.get(rounded) ?? 0) + dt;
        holdMs.set(rounded, total);
        if (total >= HOLD_MS && !heldRef.current.has(rounded)) {
          heldRef.current.add(rounded);
          lastNew = now;
          setHeld([...heldRef.current].sort((a, b) => a - b));
        }
      } else {
        setLive(null);
      }
      if (heldRef.current.size > 0 && now - lastNew >= QUIET_MS) {
        finishRef.current();
        return;
      }
      if (now - startedAt > 180_000) {
        finishRef.current();
        return;
      }
      audioRef.current = { ...audioRef.current!, raf: requestAnimationFrame(tick) };
    };
    audioRef.current = { ctx, stream, raf: requestAnimationFrame(tick) };
    track("task_start", { mode: "mic" });
    setPhase("listening");
    setMessage("");
  }, [analyzeRecording, detectPitch, t]);

  const computeNotes = useCallback(() => {
    let lo = nameToMidi(loSel);
    let hi = nameToMidi(hiSel);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
    if (hi < lo) {
      setPhase("error");
      setResult(null);
      setMessage(`${t.invertedTitle} ${t.inverted}`);
      return;
    }
    track("task_complete", { mode: "notes" });
    setResult({ lo, hi });
    setPhase("result");
    setMessage("");
  }, [hiSel, loSel, t]);

  const primaryClick = useCallback(() => {
    if (phase === "listening") finishRef.current();
    else if (phase !== "working") {
      if (mode === "notes") {
        if (!loSel || !hiSel) {
          setMessage(t.pickBothNotes);
          return;
        }
        computeNotes();
        return;
      }
      void startTest();
    }
  }, [computeNotes, hiSel, loSel, mode, phase, startTest, t]);

  const onRecordingChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    fileRef.current = file;
    setRecName(file ? file.name : "");
  }, []);

  const downloadCard = useCallback(() => {
    if (!result) return;
    const lo = midiToName(result.lo);
    const hi = midiToName(result.hi);
    const semis = result.hi - result.lo;
    const octaves = (semis / 12).toFixed(1);
    const band = closestVoiceType(result.lo, result.hi);
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 630;
    const g = canvas.getContext("2d");
    if (!g) return;
    g.fillStyle = "#171210";
    g.fillRect(0, 0, 1200, 630);
    g.fillStyle = "#e2a63d";
    g.fillRect(60, 60, 8, 120);
    g.fillStyle = "#f4eee3";
    g.font = "600 64px Georgia, serif";
    g.fillText("My vocal range", 96, 150);
    g.font = "400 44px Georgia, serif";
    g.fillText(`${lo} – ${hi}`, 96, 250);
    g.font = "400 34px Georgia, serif";
    g.fillStyle = "#b3a893";
    g.fillText(`${semis} semitones · ${octaves} octaves`, 96, 320);
    g.fillStyle = "#e2a63d";
    g.fillText(`Closest voice type: ${band.name}`, 96, 390);
    g.fillStyle = "#b3a893";
    g.font = "400 26px Georgia, serif";
    g.fillText("vocalrangetest — measured in the browser", 96, 540);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `vocal-range-${lo}-${hi}.png`;
    a.click();
  }, [result]);

  const reset = useCallback(() => {
    stopAudio();
    stopTone();
    heldRef.current = new Set();
    fileRef.current = null;
    setRecName("");
    setHeld([]);
    setLive(null);
    setResult(null);
    setMessage("");
    setPhase("empty");
  }, [stopAudio, stopTone]);

  // Share links restore the result: /?lo=A2&hi=G4#range-test-result
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const lo = nameToMidi(params.get("lo") ?? "");
    const hi = nameToMidi(params.get("hi") ?? "");
    if (Number.isFinite(lo) && Number.isFinite(hi) && hi >= lo) {
      setResult({ lo, hi });
      setPhase("result");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const primaryLabel = useMemo(() => {
    if (phase === "listening") return t.stopListening;
    if (phase === "working") return t.analyzing;
    if (mode === "notes") {
      if (!loSel || !hiSel) return t.pickBothNotes;
      return t.computeNotes;
    }
    return t.startMic;
  }, [hiSel, loSel, mode, phase, t]);

  const notesReady = mode === "notes" && loSel !== "" && hiSel !== "";
  const primaryDisabled = phase === "working" || (mode === "notes" && !notesReady);

  // Leaving hand-entry clears the stale note picks, so the selects always
  // read what the visitor actually chose last.
  const handleModeChange = (event: ChangeEvent<HTMLSelectElement>) => {
    setMode(event.target.value as Mode);
  };

  const runExample = () => {
    setMode("notes");
    setLoSel("G2");
    setHiSel("F4");
    setResult({ lo: nameToMidi("G2"), hi: nameToMidi("F4") });
    setPhase("result");
    setMessage(t.exampleRest);
  };

  const epLow = result ? cellIndex(result.lo) : -1;
  const epHigh = result ? cellIndex(result.hi) : -1;
  const liveCell = live ? cellIndex(live.midi) : -1;

  return (
    <section
      className="vt-tool"
      id="range-test"
      data-tool
      data-capability="mic-vocal-range-test"
      data-operation="tool-spec"
      data-state={phase}
      data-mode={mode}
      data-upload="open"
      aria-label={t.toolLabel}
    >
      <p className="vt-tool-label" id="howto">
        <strong>{t.howTo}</strong> {t.howToRest}
      </p>

      <div className="vt-ruler" aria-hidden="true">
        <div className="vt-keys">
          {RULER.map((cell, i) => {
            const cls = ["vt-key", cell.black ? "black" : ""].filter(Boolean).join(" ");
            const state =
              phase === "result" && i >= epLow && i <= epHigh
                ? i === epLow
                  ? `${cls} in ep ep-low`
                  : i === epHigh
                    ? `${cls} in ep ep-high`
                    : `${cls} in`
                : phase !== "empty" && i === liveCell
                  ? `${cls} live`
                  : cls;
            return <div key={i} className={state} />;
          })}
        </div>
        <div className="vt-octaves">
          <span>C2</span>
          <span>C3</span>
          <span>C4 · middle C</span>
          <span>C5</span>
          <span>C6</span>
        </div>
      </div>

      <div className="vt-result" data-tool-output>
        {message !== "" && (
          <p className="vt-error" role="status">
            <b>{message}</b>
          </p>
        )}
        <p className="vt-range">
          {result ? `${midiToName(result.lo)} – ${midiToName(result.hi)}` : ""}
        </p>
        <p className="vt-range-labels">
          {result ? `${t.lowest} ${midiToName(result.lo)} · ${t.highest} ${midiToName(result.hi)}` : ""}
        </p>
        <p className="vt-meta">
          {result
            ? `${result.hi - result.lo} ${t.semitones} · ${((result.hi - result.lo) / 12).toFixed(1)} ${t.octaves}`
            : ""}
        </p>
        <p className="vt-type">
          {result ? (
            <>
              {t.closestType} <b>{closestVoiceType(result.lo, result.hi).name}</b>
            </>
          ) : null}
        </p>
        <div className="vt-quiet-actions">
          <button type="button" onClick={() => playNote("lo")}>
            {playing === "lo" ? t.pause : t.playLowest}
          </button>
          <button type="button" onClick={() => playNote("hi")}>
            {playing === "hi" ? t.pause : t.playHighest}
          </button>
          <button type="button" onClick={downloadCard}>
            {t.downloadCard}
          </button>
          <button type="button" onClick={reset}>
            {t.testAgain}
          </button>
        </div>
      </div>

      {progress !== null && (
        <div className="vt-progress">
          <div
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t.analyzing}
          >
            <div style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      <div className="vt-controls capability-actions">
        <button
          className="vt-btn-primary primary"
          type="button"
          data-jtbd-action={t.startMic}
          onClick={primaryClick}
          data-stop={phase === "listening" ? "" : undefined}
          aria-disabled={primaryDisabled || undefined}
        >
          <span className="when-empty">{primaryLabel}</span>
          <span className="when-listening">{t.stopListening}</span>
          <span className="when-working">{t.analyzing}</span>
        </button>

        {mode === "notes" && (
          <button
            className="vt-quiet"
            type="button"
            onClick={() => setMode("mic")}
          >
            {t.singInstead}
          </button>
        )}

        <div className="vt-mode-row">
          <label className="vt-mode">
            <span>{t.modeLabel}</span>
            <select
              data-tool-input="mode"
              aria-label={t.modeLabel}
              value={mode}
              onChange={handleModeChange}
            >
              <option value="mic">{t.modeMic}</option>
              <option value="notes">{t.modeNotes}</option>
            </select>
          </label>
        </div>

        <div className="vt-upload-form" id="uploadForm">
          <label className="vt-drop" data-drop>
            <span>{recName || t.dropHint}</span>
            <span className="vt-choose">{t.chooseFile}</span>
            <input
              type="file"
              data-tool-input="clip"
              accept="audio/*,.mp3,.wav,.ogg,.webm"
              aria-label={t.analyzeRecording}
              onChange={onRecordingChange}
            />
          </label>
        </div>

        <p className="vt-example-row">
          <button type="button" className="vt-quiet" data-shipsite-example onClick={runExample}>
            {t.tryExample}
          </button>
        </p>
        <p className="vt-credit" data-shipsite-example-credit>
          {t.exampleCredit}
        </p>

        <div className="vt-notes-form">
          <select
            data-tool-input="lowest"
            aria-label={t.lowestNote}
            value={loSel}
            onChange={(event) => { setLoSel(event.target.value); if (result) { setResult(null); setPhase("empty"); } }}
          >
            <option value="">{t.lowestNote}</option>
            {[...new Set(LOW_OPTIONS)].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <select
            data-tool-input="highest"
            aria-label={t.highestNote}
            value={hiSel}
            onChange={(event) => { setHiSel(event.target.value); if (result) { setResult(null); setPhase("empty"); } }}
          >
            <option value="">{t.highestNote}</option>
            {[...new Set(HIGH_OPTIONS)].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        <p className="vt-privacy">
          {t.privacyLine} <a href="/privacy/">{t.details}</a>
        </p>
      </div>
    </section>
  );
}
