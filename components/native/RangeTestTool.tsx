"use client";

// The vocal range test, drawn as the approved comp draws it: the lit keyboard
// strip on top, one hint line, the microphone path as the main path
// (Start microphone ⇄ Stop, ready on arrival), a collapsed fallback holding
// the recording upload and the two-note manual path, and one result bay.
// Two plan specs share this instrument (mic-range-test owns the card;
// upload-range-test owns the same primary action and result bay for the
// recording path), so the roots are nested and both resolve to the same
// button and bay. Detection runs in the visitor's browser (lib/pitch.ts).

import { useCallback, useEffect, useRef, useState } from "react";
import { PaywallMoments } from "@/components/Paywall";
import type { PaywallOffer } from "@/components/Paywall";
import { analyseRange, noteName, parseNote } from "@/lib/range";
import type { RangeAnswer } from "@/lib/range";
import {
  createSustainTracker,
  detectPitch,
  feedFrame,
  analyseRecording,
  encodeWav,
  freqToMidi,
} from "@/lib/pitch";
import type { SustainTracker } from "@/lib/pitch";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
// The measurement helper (lib/shipsite-events.ts): the site's own report of
// task_start / task_complete, posted to /api/_site/events at the moment each
// happens. The kit's data-state observer is best-effort; production
// measurement must not depend on it (owner-accounts.md, "Events").
import { track } from "@/lib/shipsite-events";
import { KeyboardStrip } from "./KeyboardStrip";
import { RangeResult } from "./RangeResult";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_UPLOAD_MB = "20";
const MAX_LISTEN_MS = 30_000;
const MIN_VOLUME = 0.008;
const MIN_HOLD_MS = 220;

type Phase = "ready" | "listening" | "analysing" | "result" | "error";
/** The kit's data-state vocabulary. */
const specState = (phase: Phase): "idle" | "working" | "success" | "error" =>
  phase === "ready" ? "idle" : phase === "listening" || phase === "analysing" ? "working" : phase === "result" ? "success" : "error";

type ErrorScope = "mic" | "upload" | "manual";
type ErrorCode =
  | "mic-unsupported"
  | "mic-denied"
  | "not-a-note"
  | "enter-both"
  | "inverted"
  | "no-notes"
  | "too-large"
  | "undecodable";
type ToolError = { code: ErrorCode; msg: string; scope: ErrorScope };
type Live = { midi: number | null; lowestMidi: number | null; highestMidi: number | null };

type Props = {
  t: UiStrings;
  /** Null on the voice-type page, where no plan offer shows. */
  offer?: PaywallOffer | null;
  /** The result bay's section id; the voice-type page anchors its closing to #vt-tool. */
  id?: string;
  /** On the voice-type page the hedged type estimate leads the result. */
  emphasis?: "voice-type";
};

export function RangeTestTool({ t, offer, id, emphasis }: Props) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [uploadState, setUploadState] = useState<"idle" | "working" | "success" | "error">("idle");
  const [fallbackOpen, setFallbackOpen] = useState(false);
  // The "Test with" selector: microphone (the main path), a recording file,
  // or two note names. The fallback details panel holds the file and manual
  // inputs; choosing either mode opens it.
  const [mode, setMode] = useState<"mic" | "upload" | "manual">("mic");
  const [live, setLive] = useState<Live>({ midi: null, lowestMidi: null, highestMidi: null });
  const [answer, setAnswer] = useState<RangeAnswer | null>(null);
  const [heldCount, setHeldCount] = useState<number | null>(null);
  const [error, setError] = useState<ToolError | null>(null);
  const [capped, setCapped] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [a4, setA4] = useState(440);
  const [manual, setManual] = useState({ low: "", high: "" });
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const trackerRef = useRef<SustainTracker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const bufRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const lowInputRef = useRef<HTMLInputElement | null>(null);
  const highInputRef = useRef<HTMLInputElement | null>(null);
  const fallbackRef = useRef<HTMLDetailsElement | null>(null);

  const stopEverything = useCallback(() => {
    if (rafRef.current != null) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    if (streamRef.current) streamRef.current.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (sourceRef.current) sourceRef.current.disconnect();
    sourceRef.current = null;
    if (analyserRef.current) analyserRef.current.disconnect();
    analyserRef.current = null;
    if (audioCtxRef.current) void audioCtxRef.current.close();
    audioCtxRef.current = null;
    previewRef.current?.pause();
    trackerRef.current = null;
  }, []);

  useEffect(() => () => stopEverything(), [stopEverything]);

  // A tap on a "Test with" option must visibly do something: switch the
  // highlighted mode and, for the file and two-note paths, open the panel
  // that holds those inputs and bring it into view.
  const chooseMode = (next: "mic" | "upload" | "manual") => {
    setMode(next);
    if (next === "mic") return;
    setFallbackOpen(true);
    window.requestAnimationFrame(() =>
      fallbackRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
    );
  };

  const setToolError = (err: ToolError) => {
    setError(err);
    setPhase("error");
  };

  const startMic = async () => {
    setError(null);
    setCapped(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      await ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyserRef.current = analyser;
      sourceRef.current = ctx.createMediaStreamSource(stream);
      sourceRef.current.connect(analyser);
      bufRef.current = new Float32Array(analyser.fftSize);
      trackerRef.current = createSustainTracker();
      // Record the session, so the finished run keeps a clip the visitor can play back.
      try {
        const Recorder = typeof MediaRecorder !== "undefined" ? MediaRecorder : null;
        if (Recorder) {
          const rec = new Recorder(stream);
          chunksRef.current = [];
          rec.ondataavailable = (e) => {
            if (e.data.size > 0) chunksRef.current.push(e.data);
          };
          rec.start();
          recorderRef.current = rec;
        }
      } catch {
        recorderRef.current = null;
      }
      setLive({ midi: null, lowestMidi: null, highestMidi: null });
      setPhase("listening");
      track("task_start", { tool: "mic-range-test", mode: "mic" });
      const started = performance.now();
      const loop = () => {
        const analyserNode = analyserRef.current;
        const buf = bufRef.current;
        const tr = trackerRef.current;
        if (!analyserNode || !buf || !tr || !streamRef.current) return;
        analyserNode.getFloatTimeDomainData(buf);
        let rms = 0;
        for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
        rms = Math.sqrt(rms / buf.length);
        if (rms > MIN_VOLUME) {
          const reading = detectPitch(buf, ctx.sampleRate);
          if (reading) feedFrame(tr, reading, a4);
        }
        setLive({ midi: tr.currentMidi, lowestMidi: tr.lowestMidi, highestMidi: tr.highestMidi });
        if (performance.now() - started > MAX_LISTEN_MS) {
          stopMic();
          return;
        }
        rafRef.current = window.requestAnimationFrame(loop);
      };
      rafRef.current = window.requestAnimationFrame(loop);
    } catch (err) {
      stopEverything();
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotFoundError" || name === "OverconstrainedError" || !navigator.mediaDevices?.getUserMedia) {
        setToolError({ code: "mic-unsupported", msg: t.micUnsupported, scope: "mic" });
      } else {
        setToolError({ code: "mic-denied", msg: t.micDenied, scope: "mic" });
      }
      setFallbackOpen(true);
      // The denied visitor must meet the two working paths without hunting:
      // open the fallback panel and bring it to where they are looking.
      window.requestAnimationFrame(() =>
        fallbackRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
      );
    }
  };

  const stopMic = () => {
    const tr = trackerRef.current;
    const rec = recorderRef.current;
    recorderRef.current = null;
    const finish = () => {
      stopEverything();
      setPhase("analysing");
      if (!tr || tr.lowestMidi == null || tr.highestMidi == null) {
        setToolError({ code: "no-notes", msg: t.noNotesHeld, scope: "mic" });
        return;
      }
      const lowMidi = Math.round(tr.lowestMidi);
      const highMidi = Math.round(tr.highestMidi);
      const result = analyseRange(lowMidi, highMidi);
      setHeldCount(Math.max(1, Math.round(tr.heldCount / MIN_HOLD_MS)));
      setAnswer(result);
      setCapped(false);
      setPhase("result");
      track("task_complete", { tool: "mic-range-test", mode: "mic" });
    };
    // Flush the recording first, so the run keeps a clip the visitor can play back.
    if (rec && rec.state !== "inactive") {
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        chunksRef.current = [];
        if (clipUrl) URL.revokeObjectURL(clipUrl);
        if (blob.size > 0) setClipUrl(URL.createObjectURL(blob));
        finish();
      };
      rec.stop();
    } else {
      finish();
    }
  };

  const runUpload = async () => {
    if (!file) return;
    setError(null);
    setCapped(false);
    setUploadState("working");
    setPhase("analysing");
    track("task_start", { tool: "upload-range-test", mode: "upload" });
    setProgress(0);
    try {
      const result = await analyseRecording(file, {
        a4,
        maxSeconds: 120,
        onProgress: (p) => {
          setProgress(p);
          if (p >= 0.999) setPhase("analysing");
        },
      });
      if (result.lowestMidi == null || result.highestMidi == null) {
        setToolError({ code: "no-notes", msg: t.noNotesHeld, scope: "upload" });
        setUploadState("error");
        return;
      }
      const analysed = analyseRange(Math.round(result.lowestMidi), Math.round(result.highestMidi));
      setHeldCount(result.heldCount);
      setAnswer(analysed);
      setCapped(result.capped);
      // Hand playback a WAV rendered from the decoded samples, always: the
      // analysis context closes inside analyseRecording, so its AudioBuffer is
      // not replayable everywhere — playback goes through the <audio> element.
      if (result.clip) {
        if (clipUrl) URL.revokeObjectURL(clipUrl);
        setClipUrl(URL.createObjectURL(encodeWav(result.clip.channels, result.clip.sampleRate)));
      }
      setPhase("result");
      setUploadState("success");
      track("task_complete", { tool: "upload-range-test", mode: "upload" });
    } catch (err) {
      setToolError({ code: "undecodable", msg: t.uploadUndecodable, scope: "upload" });
      setUploadState("error");
    }
  };

  const acceptFile = (f: File | null) => {
    if (!f) return;
    stopEverything();
    if (f.size > MAX_UPLOAD_BYTES) {
      setToolError({
        code: "too-large",
        msg: formatMessage(t.uploadTooLarge, { limit: MAX_UPLOAD_MB }),
        scope: "upload",
      });
      setUploadState("error");
      setFile(null);
      return;
    }
    setError(null);
    setAnswer(null);
    setHeldCount(null);
    setCapped(false);
    setPhase("ready");
    setUploadState("idle");
    setLive({ midi: null, lowestMidi: null, highestMidi: null });
    setFile(f);
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    setClipUrl(URL.createObjectURL(f));
    setPreviewing(false);
  };

  const computeManual = () => {
    const low = parseNote(lowInputRef.current?.value ?? "");
    const high = parseNote(highInputRef.current?.value ?? "");
    if (low == null || high == null) {
      setToolError({
        code: "not-a-note",
        msg: formatMessage(t.errorNotANote, { raw: (low == null ? manual.low : manual.high) || "—" }),
        scope: "manual",
      });
      (low == null ? lowInputRef : highInputRef).current?.focus();
      return;
    }
    if (low >= high) {
      setToolError({ code: "inverted", msg: t.errorInverted, scope: "manual" });
      return;
    }
    setError(null);
    setUploadState("idle");
    setPhase("analysing");
    track("task_start", { tool: "mic-range-test", mode: "manual" });
    setProgress(0.5);
    window.setTimeout(() => {
      const result = analyseRange(low, high);
      setHeldCount(null);
      setAnswer(result);
      setCapped(false);
      setPhase("result");
      setFallbackOpen(false);
      track("task_complete", { tool: "mic-range-test", mode: "manual" });
    }, 250);
  };

  const retest = () => {
    stopEverything();
    setAnswer(null);
    setHeldCount(null);
    setError(null);
    setCapped(false);
    setLive({ midi: null, lowestMidi: null, highestMidi: null });
    setUploadState("idle");
    setFile(null);
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    setClipUrl(null);
    setPreviewing(false);
    setPhase("ready");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const stopPreview = useCallback(() => {
    previewRef.current?.pause();
    setPreviewing(false);
  }, []);

  const togglePreview = () => {
    const el = previewRef.current;
    if (!el) return;
    if (previewing) {
      el.pause();
      return;
    }
    // No seek before play(): on a preload="none" element the forced load aborts
    // the playback play() just started. The rewind happens in onEnded instead.
    void el.play().catch(() => setPreviewing(false));
  };

  const busy = phase === "analysing";
  const primaryLabel =
    busy
      ? t.analysingButton
      : phase === "listening"
        ? t.stopMic
        : phase === "result"
          ? t.testAgain
          : file
            ? t.analyseRecording
            : t.startMic;

  const primaryPressed = () => {
    if (busy) return;
    if (phase === "listening") {
      stopMic();
      return;
    }
    if (phase === "result") {
      retest();
      return;
    }
    if (file) {
      runUpload();
      return;
    }
    void startMic();
  };

  const manualTouched =
    parseNote(manual.low) != null && parseNote(manual.high) != null;

  const keyboard = (
    <KeyboardStrip
      low={answer?.lowMidi ?? null}
      high={answer?.highMidi ?? null}
      comfortLow={answer ? parseNote(answer.comfortLowName) : null}
      comfortHigh={answer ? parseNote(answer.comfortHighName) : null}
      liveNote={phase === "listening" ? live.midi : null}
      showLive={phase === "listening"}
    />
  );

  return (
    <PaywallMoments>
      <section id={id ?? "tool"} className="vt-stage" data-instrument aria-label={t.toolAriaLabel}>
        <div className="vt-head">{keyboard}</div>
        <p className="tool-hint">{t.micInstruct}</p>
        <section
          className="spec-root"
          data-capability="mic-range-test"
          data-operation="tool-spec"
          data-state={specState(phase)}
          data-mode={mode === "manual" ? "manual" : file ? "upload" : "mic"}
          data-error={error && error.scope !== "upload" ? error.code : undefined}
        >
          <div
            className="spec-inner"
            data-capability="upload-range-test"
            data-operation="tool-spec"
            data-state={uploadState}
            data-error={error?.scope === "upload" ? error.code : undefined}
          >
            <div className="capability-actions">
              <div className="mode-row" role="group" aria-label={t.testWithLabel}>
                <span className="mode-label" aria-hidden="true">{t.testWithLabel}</span>
                {([
                  ["mic", t.modeMic],
                  ["upload", t.modeUpload],
                  ["manual", t.modeManual],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`mode-chip${mode === value ? " active" : ""}`}
                    aria-pressed={mode === value}
                    onClick={() => chooseMode(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {!file && phase === "ready" ? <p className="tool-hint mic-why">{t.micWhy}</p> : null}
              <button
                id="start"
                type="button"
                className="tool-primary primary"
                data-jtbd-action
                aria-disabled={busy || undefined}
                onClick={primaryPressed}
              >
                {primaryLabel}
              </button>
              {phase === "listening" ? (
                <p className="readout" aria-live="polite">
                  {t.listeningLine}{" "}
                  {live.midi != null
                    ? formatMessage(t.liveNowNoHz, { note: noteName(Math.round(live.midi)) })
                    : t.liveNothingYet}
                  {live.lowestMidi != null ? ` ${formatMessage(t.liveLowest, { note: noteName(Math.round(live.lowestMidi)) })}` : ""}
                  {live.highestMidi != null ? ` ${formatMessage(t.liveHighest, { note: noteName(Math.round(live.highestMidi)) })}` : ""}
                </p>
              ) : null}
            </div>
            {error && error.scope !== "upload" ? (
              <div className="alert error" role="alert" data-error-code={error.code}>
                <p className="title">{error.msg}</p>
                {error.scope === "mic" && (error.code === "mic-denied" || error.code === "mic-unsupported") ? (
                  <p className="alert-note">{t.micDeniedFallback}</p>
                ) : null}
                {error.scope === "mic" && (error.code === "mic-denied" || error.code === "mic-unsupported") ? (
                  <div className="alert-actions">
                    <button
                      id="fallback-manual"
                      type="button"
                      className="tool-primary primary"
                      onClick={() => {
                        setFallbackOpen(true);
                        lowInputRef.current?.focus();
                      }}
                    >
                      {t.manualCta}
                    </button>
                    <button
                      id="fallback-upload"
                      type="button"
                      className="tool-primary primary"
                      onClick={() => {
                        setFallbackOpen(true);
                        fileInputRef.current?.click();
                      }}
                    >
                      {t.uploadCta}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {file || clipUrl ? (
              <div className="clip-preview">
                <button
                  id="preview"
                  type="button"
                  className="quiet-link"
                  disabled={!clipUrl || undefined}
                  title={clipUrl ? t.playClip : t.noRecordingHint}
                  onClick={clipUrl ? togglePreview : undefined}
                  aria-label={previewing ? t.pauseClip : clipUrl ? t.playClip : t.noRecording}
                >
                  {previewing ? t.pauseClip : clipUrl ? t.playClip : t.noRecording}
                </button>
                {!clipUrl ? <p className="tool-hint">{t.noRecordingHint}</p> : null}
                <audio
                  ref={previewRef}
                  src={clipUrl ?? undefined}
                  onEnded={() => {
                    const el = previewRef.current;
                    if (el && el.duration) el.currentTime = 0;
                    setPreviewing(false);
                  }}
                  onPlay={() => setPreviewing(true)}
                  onPause={() => setPreviewing(false)}
                  preload="none"
                />
              </div>
            ) : null}
            <details
              ref={fallbackRef}
              className="fallback"
              open={fallbackOpen}
              onToggle={(e) => setFallbackOpen((e.target as HTMLDetailsElement).open)}
            >
              <summary>{t.fallbackSummary}</summary>
              <div className="fallback-body">
                <div
                  id="drop"
                  className="dropzone"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.currentTarget.setAttribute("data-over", "");
                  }}
                  onDragLeave={(e) => e.currentTarget.removeAttribute("data-over")}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.currentTarget.removeAttribute("data-over");
                    acceptFile(e.dataTransfer.files?.[0] ?? null);
                  }}
                >
                  <p className="drop-file">{file ? file.name : t.dropFormats}</p>
                  <button
                    id="pick"
                    type="button"
                    className="quiet-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                  >
                    {t.chooseRecording}
                  </button>
                  <input
                    ref={fileInputRef}
                    id="recording"
                    type="file"
                    data-tool-input="recording"
                    className="visually-hidden"
                    accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac"
                    onChange={(e) => acceptFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                {error?.scope === "upload" ? (
                  <div className="alert error" role="alert" data-error-code={error.code}>
                    <p className="title">{error.msg}</p>
                  </div>
                ) : null}
                <fieldset className="manual-row">
                  <legend className="visually-hidden">{t.manualHeading}</legend>
                  <div className="manual-fields">
                    <div className="note-field">
                      <label htmlFor="low">{t.lowestNoteLabel}</label>
                      <input
                        ref={lowInputRef}
                        id="low"
                        type="text"
                        data-tool-input="low"
                        autoComplete="off"
                        placeholder="e.g. G2"
                        value={manual.low}
                        onChange={(e) => {
                          setManual((m) => ({ ...m, low: e.target.value }));
                          setError((cur) => (cur?.scope === "manual" ? null : cur));
                        }}
                      />
                    </div>
                    <div className="note-field">
                      <label htmlFor="high">{t.highestNoteLabel}</label>
                      <input
                        ref={highInputRef}
                        id="high"
                        type="text"
                        data-tool-input="high"
                        autoComplete="off"
                        placeholder="e.g. C5"
                        value={manual.high}
                        onChange={(e) => {
                          setManual((m) => ({ ...m, high: e.target.value }));
                          setError((cur) => (cur?.scope === "manual" ? null : cur));
                        }}
                      />
                    </div>
                  </div>
                  <button
                    id="compute"
                    type="button"
                    className="tool-primary primary small"
                    aria-disabled={!manualTouched || undefined}
                    onClick={computeManual}
                  >
                    {manualTouched ? t.computeRange : t.enterBothNotes}
                  </button>
                  {error?.scope === "manual" ? (
                    <div className="alert error" role="alert" data-error-code={error.code}>
                      <p className="title">{error.msg}</p>
                    </div>
                  ) : null}
                </fieldset>
                <div className="note-field tuning-field">
                  <label htmlFor="a4">{t.tuningLabel}</label>
                  <select id="a4" value={a4} onChange={(e) => setA4(Number(e.target.value))}>
                    <option value="440">{t.tuning440}</option>
                    <option value="432">{t.tuning432}</option>
                    <option value="442">{t.tuning442}</option>
                  </select>
                </div>
              </div>
            </details>
            {busy || (phase === "result" && answer) ? (
              <div className="ss-result">
                <h2 className="result-bay-label">{t.resultBayLabel}</h2>
                <div className="result-bay result-arrive" data-tool-output aria-live="polite">
                  {busy ? (
                    <div className="progress-line">
                      <span>{progress > 0 && progress < 1 ? formatMessage(t.analysingProgress, { pct: Math.round(progress * 100) }) : t.stageTrack}</span>
                      <div
                        className="progress-track"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round((progress > 0 && progress < 1 ? progress : 0.35) * 100)}
                      >
                        <div className="progress-fill" style={{ width: `${Math.round((progress > 0 && progress < 1 ? progress : 0.35) * 100)}%` }} />
                      </div>
                    </div>
                  ) : phase === "result" && answer ? (
                    <>
                      <RangeResult answer={answer} heldCount={heldCount} t={t} offer={offer} emphasis={emphasis} />
                      {capped ? <p className="vt-line">{formatMessage(t.cappedNote, { limit: 120 })}</p> : null}
                    </>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </section>
    </PaywallMoments>
  );
}
