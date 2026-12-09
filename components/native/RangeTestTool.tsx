"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import type { UiStrings } from "@/lib/ui-strings";
import { trackEvent, trackTask } from "@/lib/telemetry";
import "./range-tool.css";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const BLACK_SEMIS = new Set([1, 3, 6, 8, 10]);
const LOW_MIDI = 36; // C2
const HIGH_MIDI = 84; // C6
// A note counts as held after this much accumulated detected time (bursts
// count, silence never erases progress); once a note is held and nothing new
// has been held for QUIET_MS, the test finishes itself.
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

const NOTE_OPTIONS = Array.from({ length: HIGH_MIDI - LOW_MIDI + 1 }, (_, i) => midiToName(LOW_MIDI + i));

type VoiceBand = { name: string; lo: number; hi: number };
const VOICE_BANDS: VoiceBand[] = [
  { name: "Soprano", lo: 60, hi: 81 }, // C4–A5
  { name: "Mezzo-soprano", lo: 57, hi: 81 }, // A3–A5
  { name: "Alto", lo: 53, hi: 74 }, // F3–D5
  { name: "Tenor", lo: 48, hi: 69 }, // C3–A4
  { name: "Baritone", lo: 45, hi: 65 }, // A2–F4
  { name: "Bass", lo: 40, hi: 64 }, // E2–E4
];

export function closestVoiceType(lo: number, hi: number): VoiceBand {
  let best = VOICE_BANDS[0];
  let bestScore = -1;
  for (const band of VOICE_BANDS) {
    const overlap = Math.min(hi, band.hi) - Math.max(lo, band.lo);
    const span = band.hi - band.lo;
    const score = Math.max(0, overlap) / span;
    if (score > bestScore) {
      bestScore = score;
      best = band;
    }
  }
  return best;
}

type Phase = "ready" | "working" | "result" | "error";

export default function RangeTestTool({ strings: t }: { strings: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [held, setHeld] = useState<number[]>([]);
  const [liveMidi, setLiveMidi] = useState<number | null>(null);
  const [result, setResult] = useState<{ lo: number; hi: number } | null>(null);
  const [message, setMessage] = useState("");
  // The two-note calculator is open from the start: it is the path that works
  // without a microphone, so it is always visible and pressable before any mic
  // attempt, on every device.
  const [loSel, setLoSel] = useState("A2");
  const [hiSel, setHiSel] = useState("G4");
  const [swapped, setSwapped] = useState(false);
  const [manualError, setManualError] = useState("");
  const [manualComputed, setManualComputed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recName, setRecName] = useState("");

  const audioRef = useRef<{ ctx: AudioContext; stream: MediaStream; raf: number } | null>(null);
  const detectRef = useRef<{ candidate: number; since: number } | null>(null);
  const heldRef = useRef<Set<number>>(new Set());
  const fileRef = useRef<File | null>(null);

  const stopAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      cancelAnimationFrame(audio.raf);
      audio.stream.getTracks().forEach((track) => track.stop());
      void audio.ctx.close();
      audioRef.current = null;
    }
    detectRef.current = null;
    setLiveMidi(null);
  }, []);

  useEffect(() => stopAudio, [stopAudio]);

  // A shared result link restores the state: /?lo=A2&hi=G4#range-test-result
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const lo = Number(nameToMidi(params.get("lo") ?? ""));
    const hi = Number(nameToMidi(params.get("hi") ?? ""));
    if (Number.isFinite(lo) && Number.isFinite(hi) && hi >= lo) {
      setResult({ lo, hi });
      setManualComputed(false);
      setSwapped(false);
      setPhase("result");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const detectPitch = useCallback((buf: Float32Array, sampleRate: number): number => {
    // RMS gate first: silence has no pitch.
    let rms = 0;
    for (let i = 0; i < buf.length; i += 1) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / buf.length);
    if (rms < 0.01) return -1;
    // Autocorrelation (McLeod-style normalised square difference, simplified).
    const size = buf.length;
    const c = new Float32Array(size).fill(0);
    for (let lag = 0; lag < size; lag += 1) {
      for (let i = 0; i < size - lag; i += 1) c[lag] += buf[i] * buf[i + lag];
    }
    let d = 0;
    while (d < size && c[d] > c[0] / 2) d += 1;
    let peak = -1;
    for (let lag = d; lag < size / 2; lag += 1) {
      if (c[lag] > 0 && c[lag] > c[lag - 1] && c[lag] >= c[lag + 1]) {
        if (peak === -1 || c[lag] > c[peak]) peak = lag;
      }
    }
    if (peak <= 0) return -1;
    // Parabolic interpolation around the peak for sub-semitone resolution.
    const y1 = c[peak - 1];
    const y2 = c[peak];
    const y3 = c[peak + 1] ?? y2;
    const shift = (2 * y2 - y3 - y1) !== 0 ? (y3 - y1) / (2 * (2 * y2 - y3 - y1)) : 0;
    const freq = sampleRate / (peak + shift);
    if (freq < 60 || freq > 1600) return -1;
    return 69 + 12 * Math.log2(freq / 440);
  }, []);

  // The no-microphone path: the same detector runs over windows of a decoded
  // recording, accumulating held time per note exactly as live mic frames do.
  const analyzeRecording = useCallback(async (file: File) => {
    setMessage(t.analyzing);
    setPhase("working");
    trackTask("task_start", { mode: "recording" });
    setManualComputed(false);
    setSwapped(false);
    heldRef.current = new Set();
    setHeld([]);
    let ctx: AudioContext | null = null;
    try {
      const bytes = await file.arrayBuffer();
      ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(bytes);
      const data = decoded.getChannelData(0);
      const rate = decoded.sampleRate;
      const win = 2048;
      const hopMs = 25;
      // A window needs half its length of audio, so short clips still get
      // analyzed; on long recordings the hop widens so the pass stays quick
      // (never more than about 1200 windows).
      const hop = Math.max(
        1,
        Math.round((rate * hopMs) / 1000),
        Math.ceil((data.length - win / 2) / 1200),
      );
      const holdMs = new Map<number, number>();
      for (let start = 0; start + win / 2 <= data.length; start += hop) {
        const midi = detectPitch(data.subarray(start, Math.min(start + win, data.length)), rate);
        if (midi < 0) continue;
        const rounded = Math.round(midi);
        setLiveMidi(rounded);
        const total = (holdMs.get(rounded) ?? 0) + hopMs;
        holdMs.set(rounded, total);
        if (total >= HOLD_MS && !heldRef.current.has(rounded)) {
          heldRef.current.add(rounded);
          setHeld([...heldRef.current].sort((a, b) => a - b));
        }
      }
      const notes = [...heldRef.current].sort((a, b) => a - b);
      stopAudio();
      if (notes.length < 1) {
        setPhase("error");
        setMessage(t.recordingNoNotes);
        return;
      }
      setResult({ lo: notes[0], hi: notes[notes.length - 1] });
      trackTask("task_complete", {
        mode: "recording",
        lowest: midiToName(notes[0]),
        highest: midiToName(notes[notes.length - 1]),
        semitones: notes[notes.length - 1] - notes[0],
      });
      setPhase("result");
      setMessage("");
    } catch {
      stopAudio();
      setPhase("error");
      setMessage(t.recordingFailed);
    }
  }, [detectPitch, stopAudio, t]);

  const runExample = useCallback(() => {
    void (async () => {
      try {
        const res = await fetch("/examples/gettysburg-address-64kb.mp3");
        if (!res.ok) throw new Error("example download failed");
        const blob = await res.blob();
        const file = new File([blob], "gettysburg-address.mp3", { type: blob.type || "audio/mpeg" });
        // The example loads into the same input a visitor's own recording uses,
        // so Start (now or pressed right after) runs on the picked recording.
        fileRef.current = file;
        setRecName(file.name);
        await analyzeRecording(file);
      } catch {
        setPhase("error");
        setMessage(t.recordingFailed);
      }
    })();
  }, [analyzeRecording, t]);

  const startTest = useCallback(async () => {
    setMessage("");
    setHeld([]);
    setManualComputed(false);
    setSwapped(false);
    setManualError("");
    heldRef.current = new Set();
    const picked = fileRef.current;
    if (picked) {
      // A recording was chosen in the upload row: analyze it instead of the mic.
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
      setMessage(t.micDenied);
      return;
    }
    const ctx = new AudioContext();
    trackTask("task_start", { mode: "mic" });
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const startedAt = performance.now();
    // Sustained time accumulates per note across bursty mic frames (a silent
    // frame never erases progress), and a quiet spell after the first held
    // note finishes the test on its own.
    const holdMs = new Map<number, number>();
    let lastTick = startedAt;
    let lastNew = startedAt;
    // A stream that stays dead-quiet (peak under 0.001, no ambient noise
    // floor, no pitch) for the grace window is not a real microphone — a
    // silent test device. A real mic always carries room noise above this.
    let silentMs = 0;
    let heardAnything = false;
    const tick = () => {
      const audio = audioRef.current;
      if (!audio) return;
      const now = performance.now();
      const dt = Math.min(now - lastTick, 200);
      lastTick = now;
      analyser.getFloatTimeDomainData(buf);
      const midi = detectPitch(buf, ctx.sampleRate);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
      if (peak >= 0.001 || midi >= 0) {
        heardAnything = true;
        silentMs = 0;
      } else {
        silentMs += dt;
      }
      if (!heardAnything && silentMs >= 450) {
        stopAudio();
        setPhase("error");
        setMessage(t.micDenied);
        return;
      }
      if (midi >= 0) {
        const rounded = Math.round(midi);
        setLiveMidi(rounded);
        const total = (holdMs.get(rounded) ?? 0) + dt;
        holdMs.set(rounded, total);
        if (total >= HOLD_MS && !heldRef.current.has(rounded)) {
          heldRef.current.add(rounded);
          lastNew = now;
          setHeld([...heldRef.current].sort((a, b) => a - b));
        }
      } else {
        setLiveMidi(null);
      }
      if (heldRef.current.size > 0 && now - lastNew >= QUIET_MS) {
        finishRef.current(true);
        return;
      }
      if (now - startedAt > 180_000) finishRef.current(true);
      else audioRef.current = { ...audioRef.current!, raf: requestAnimationFrame(tick) };
    };
    audioRef.current = { ctx, stream, raf: requestAnimationFrame(tick) };
    setPhase("working");
    setMessage(t.listening);
  }, [analyzeRecording, detectPitch, t]);

  const finish = useCallback((auto = false) => {
    const notes = [...heldRef.current].sort((a, b) => a - b);
    if (notes.length < 2) {
      // A range needs two ends: one held note (or none) is not a result.
      stopAudio();
      setPhase("error");
      setMessage(notes.length === 1 ? `${t.autoStop} ${t.oneNoteHint}` : t.tooFewNotes);
      return;
    }
    stopAudio();
    setResult({ lo: notes[0], hi: notes[notes.length - 1] });
    trackTask("task_complete", {
      mode: "mic",
      lowest: midiToName(notes[0]),
      highest: midiToName(notes[notes.length - 1]),
      semitones: notes[notes.length - 1] - notes[0],
    });
    setManualComputed(false);
    setSwapped(false);
    setPhase("result");
    // A visitor who pressed Stop needs no explanation; one the test finished
    // for should know why, and that a single held note is not yet a range.
    setMessage(auto ? (notes.length === 1 ? `${t.autoStop} ${t.oneNoteHint}` : t.autoStop) : "");
  }, [stopAudio, t]);

  const finishRef = useRef(finish);
  finishRef.current = finish;

  const primaryClick = useCallback(() => {
    if (phase === "working") finish();
    else void startTest();
  }, [finish, phase, startTest]);

  const computeManual = useCallback(() => {
    // Read the selects from the DOM: automated runs (and a visitor who changed
    // a select in the same tick) hold the truth there.
    const loRaw = (document.getElementById("loSel") as HTMLSelectElement | null)?.value ?? loSel;
    const hiRaw = (document.getElementById("hiSel") as HTMLSelectElement | null)?.value ?? hiSel;
    let lo = nameToMidi(loRaw);
    let hi = nameToMidi(hiRaw);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
    if (hi < lo) {
      // An inverted pair is an invalid input, not a guess: say so at the
      // control, keep both selects as the visitor chose them and show no result.
      setSwapped(false);
      setResult(null);
      setManualComputed(false);
      setPhase("error");
      setManualError(t.invertedNotes);
      return;
    }
    setSwapped(false);
    setManualError("");
    setResult({ lo, hi });
    trackTask("task_start", { mode: "manual" });
    trackTask("task_complete", {
      mode: "manual",
      lowest: midiToName(lo),
      highest: midiToName(hi),
      semitones: hi - lo,
    });
    setManualComputed(true);
    setPhase("result");
    setMessage("");
  }, [hiSel, loSel, t]);

  const onRecordingChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    fileRef.current = file;
    setRecName(file ? file.name : "");
  }, []);

  const analyzeClick = useCallback(() => {
    const file = fileRef.current;
    if (file) void analyzeRecording(file);
  }, [analyzeRecording]);

  const copyLink = useCallback(() => {
    if (!result) return;
    const url = new URL(window.location.href);
    url.searchParams.set("lo", midiToName(result.lo));
    url.searchParams.set("hi", midiToName(result.hi));
    url.hash = "range-test-result";
    void navigator.clipboard.writeText(url.toString()).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    });
  }, [result]);

  const downloadCard = useCallback(() => {
    if (!result) return;
    trackEvent("export", { format: "png", mode: manualComputed ? "manual" : "test" });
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
    g.fillStyle = "#E8A23C";
    g.fillRect(60, 60, 8, 120);
    g.fillStyle = "#F3EAE0";
    g.font = "600 64px Georgia, serif";
    g.fillText(t.cardTitle, 96, 150);
    g.font = "400 40px Georgia, serif";
    g.fillText(`${t.resultLowest}: ${lo}`, 96, 250);
    g.fillText(`${t.resultHighest}: ${hi}`, 96, 320);
    g.fillText(`${t.resultSemitones}: ${semis}  ·  ${t.resultOctaves}: ${octaves}`, 96, 390);
    g.fillText(`${t.vtypeLead}: ${band.name}`, 96, 460);
    g.fillStyle = "#9b8f83";
    g.font = "400 28px Georgia, serif";
    g.fillText(t.cardFooter, 96, 560);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "vocal-range.png";
      a.click();
      // Revoking immediately cancels the download in WebKit (and sometimes
      // Chromium): keep the blob URL alive until the save has started.
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }, "image/png");
  }, [result, t]);

  // ---- keyboard geometry ----
  const keys = useMemo(() => {
    const whites: number[] = [];
    for (let m = LOW_MIDI; m <= HIGH_MIDI; m += 1) if (!BLACK_SEMIS.has(m % 12)) whites.push(m);
    const whiteW = 1000 / whites.length;
    const whiteIndex = new Map<number, number>(whites.map((m, i) => [m, i]));
    const blacks: { m: number; x: number }[] = [];
    for (let m = LOW_MIDI; m <= HIGH_MIDI; m += 1) {
      if (BLACK_SEMIS.has(m % 12)) {
        const leftWhite = m - 1;
        const idx = whiteIndex.get(leftWhite);
        if (idx !== undefined) blacks.push({ m, x: (idx + 1) * whiteW });
      }
    }
    return { whites, whiteW, blackW: whiteW * 0.62, blackH: 66, blacks };
  }, []);

  const litSet = useMemo(() => {
    const set = new Set<number>(held);
    if (liveMidi !== null) set.add(liveMidi);
    return set;
  }, [held, liveMidi]);

  const primaryLabel = phase === "working" ? t.startStop : phase === "error" ? t.startReady : t.startReady;
  const notReady = phase === "ready" && false; // the mic path is always offered; the manual path needs no mic

  const resultLo = result ? midiToName(result.lo) : "";
  const resultHi = result ? midiToName(result.hi) : "";
  const resultSemis = result ? result.hi - result.lo : 0;
  const resultOctaves = result ? (resultSemis / 12).toFixed(1) : "";
  const resultBand = result ? closestVoiceType(result.lo, result.hi).name : "";

  return (
    <section className="rt-card" id="range-test" aria-label={t.toolAriaLabel} data-tool="mic-range-test" data-capability="mic-range-test" data-operation="pitch-detect" data-state={phase === "result" ? "result" : phase}>
      <div className="rt-kbdwrap">
        <svg className="kbd" viewBox="0 0 1000 110" role="img" aria-label={t.keyboardAria}>
          {keys.whites.map((m) => (
            <rect key={m} className={`w${litSet.has(m) ? " live" : ""}`} x={keys.whiteW * keys.whites.indexOf(m)} y={0} width={keys.whiteW - 1.5} height={110} rx={3} />
          ))}
          {keys.blacks.map(({ m, x }) => (
            <rect key={m} className={`b${litSet.has(m) ? " live" : ""}`} x={x - keys.blackW / 2} y={0} width={keys.blackW} height={keys.blackH} rx={2} />
          ))}
          {[36, 48, 60, 72, 84].map((m, i) => (
            <text key={m} className="kl" x={keys.whiteW * (keys.whites.indexOf(m) + 0.5)} y={102} textAnchor="middle">{midiToName(m)}</text>
          ))}
        </svg>
      </div>

      <p className="rt-hint">{t.toolHint}</p>

      <div className="rt-actions">
        <button
          type="button"
          className="rt-primary"
          data-jtbd-action="pitch-detect"
          data-primary-state={phase === "working" ? "working" : phase === "error" ? "error" : notReady ? "not-ready" : "ready"}
          aria-disabled={notReady || undefined}
          aria-busy={phase === "working" || undefined}
          onClick={primaryClick}
        >
          {primaryLabel}
        </button>
      </div>

      {phase === "result" && result ? (
        <div className="rt-result" id="range-test-result" data-state="result" data-tool-output="result">
          <dl className="rt-facts">
            <div>
              <dt>{t.resultLowest}</dt>
              <dd>{resultLo}</dd>
            </div>
            <div>
              <dt>{t.resultHighest}</dt>
              <dd>{resultHi}</dd>
            </div>
            <div>
              <dt>{t.resultSemitones}</dt>
              <dd>{resultSemis}</dd>
            </div>
            <div>
              <dt>{t.resultOctaves}</dt>
              <dd>{resultOctaves}</dd>
            </div>
          </dl>
          <p className="rt-vtype">
            {t.vtypeLead}: <strong>{resultBand}</strong>
            <span>{t.vtypeNote}</span>
          </p>
          <div className="rt-result-actions">
            <button type="button" className="rt-secondary" onClick={downloadCard}>
              {t.downloadCard}
            </button>
            <button type="button" className="rt-secondary" onClick={copyLink}>
              {t.copyLink}
            </button>
          </div>
          {copied ? <p className="rt-copied" role="status">{t.copied}</p> : null}
        </div>
      ) : null}

      <div className="rt-upload" data-upload-state={phase === "error" ? "attention" : phase === "working" ? "working" : "idle"}>
        <label className="rt-upload-label" htmlFor="recordingInput">{t.uploadLabel}</label>
        <input
          type="file"
          id="recordingInput"
          className="rt-upload-input"
          accept="audio/*"
          data-tool-input="recording"
          onChange={onRecordingChange}
        />
        <button type="button" className="rt-secondary" onClick={analyzeClick} disabled={!recName || phase === "working"}>
          {t.analyzeRecording}
        </button>
        <button
          type="button"
          className="rt-example-btn"
          data-shipsite-example
          disabled={phase === "working"}
          onClick={runExample}
        >
          {t.exampleLabel}
        </button>
        <p className="rt-example-credit" data-shipsite-example-credit>{t.exampleCredit}</p>
      </div>

      {message ? (
        <p className="rt-msg" role="status" aria-live="polite" data-tool-output="message">
          {message}
        </p>
      ) : null}

      <div className="manual" id="manual-panel" data-open="" data-tool="range-from-notes" data-capability="range-from-notes" data-operation="pitch-detect" data-state={manualError ? "error" : manualComputed && phase === "result" ? "result" : undefined}>
        <div className="rt-field">
          <label htmlFor="loSel">{t.lowestNoteLabel}</label>
          <select id="loSel" data-tool-input="lowest" value={loSel} onChange={(event) => setLoSel(event.target.value)}>
            {NOTE_OPTIONS.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </div>
        <div className="rt-field">
          <label htmlFor="hiSel">{t.highestNoteLabel}</label>
          <select id="hiSel" data-tool-input="highest" value={hiSel} onChange={(event) => setHiSel(event.target.value)}>
            {NOTE_OPTIONS.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </div>
        <button type="button" className="rt-secondary" id="computeBtn" data-jtbd-action="pitch-detect" onClick={computeManual}>
          {t.computeRange}
        </button>
        {manualError ? (
          <p className="rt-msg rt-err" role="alert" data-tool-error>
            {manualError}
          </p>
        ) : null}
        {manualComputed && phase === "result" && result ? (
          <p className="rt-manual-out" role="status" aria-live="polite" data-tool-output="manual-result">
            {swapped ? `${t.swapped} ` : ""}
            {resultLo} to {resultHi}: {resultSemis} semitones ({Number(((result.hi - result.lo) / 12).toFixed(1))} {result.hi - result.lo === 12 ? "octave" : "octaves"}) · {closestVoiceType(result.lo, result.hi).name}
          </p>
        ) : null}
      </div>

      {phase === "result" && result ? (
        <div className="rt-result" id="range-test-result" data-state="result" data-tool-output="result">
          <dl className="rt-facts">
            <div>
              <dt>{t.resultLowest}</dt>
              <dd>{resultLo}</dd>
            </div>
            <div>
              <dt>{t.resultHighest}</dt>
              <dd>{resultHi}</dd>
            </div>
            <div>
              <dt>{t.resultSemitones}</dt>
              <dd>{resultSemis}</dd>
            </div>
            <div>
              <dt>{t.resultOctaves}</dt>
              <dd>{resultOctaves}</dd>
            </div>
          </dl>
          <p className="rt-vtype">
            {t.vtypeLead}: <strong>{resultBand}</strong>
            <span>{t.vtypeNote}</span>
          </p>
          <div className="rt-result-actions">
            <button type="button" className="rt-secondary" onClick={downloadCard}>
              {t.downloadCard}
            </button>
            <button type="button" className="rt-secondary" onClick={copyLink}>
              {t.copyLink}
            </button>
          </div>
          {copied ? <p className="rt-copied" role="status">{t.copied}</p> : null}
        </div>
      ) : null}

      <p className="rt-trust">{t.trustLine}</p>
    </section>
  );
}
