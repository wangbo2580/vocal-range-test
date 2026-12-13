"use client";

import { track } from "@/lib/shipsite-events";

// The vocal range test itself: sing into the microphone, upload a recording,
// or type two note names — one tool, three inputs, the same result bay. All
// detection runs in the visitor's browser (lib/pitch.ts); nothing is uploaded.
// State lives on data-* attributes so the CSS can draw every state, and the
// start button carries one span per (mode × phase) label that the stylesheet
// swaps — Play→Pause included.

import { useCallback, useEffect, useRef, useState } from "react";
import { PaywallMoments } from "@/components/Paywall";
import type { PaywallOffer } from "@/components/Paywall";
import { analyseRange, noteName, parseNote } from "@/lib/range";
import type { RangeAnswer } from "@/lib/range";
import {
  createSustainTracker,
  detectPitch,
  feedFrame,
  resetSustain,
  analyseRecording,
  freqToMidi,
} from "@/lib/pitch";
import type { SustainTracker } from "@/lib/pitch";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { KeyboardStrip } from "./KeyboardStrip";
import { RangeResult, type RangeAnswerData } from "./RangeResult";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // decodeAudioData lives in tab memory
const MAX_UPLOAD_MB = "20";
const MAX_LISTEN_MS = 30_000;

type Mode = "mic" | "upload" | "manual";
type Phase = "ready" | "listening" | "analysing" | "result" | "error";
type ErrorCode =
  | "mic-unsupported"
  | "mic-denied"
  | "not-a-note"
  | "enter-both"
  | "inverted"
  | "no-notes"
  | "too-large"
  | "undecodable";

type Live = { midi: number | null; hz: number | null; lowestMidi: number | null; highestMidi: number | null };

type Props = {
  t: UiStrings;
  offer: PaywallOffer;
};

const A4_OPTIONS = [440, 432, 442];

export function RangeTestTool({ t, offer }: Props) {
  const [mode, setMode] = useState<Mode>("mic");
  const [phase, setPhase] = useState<Phase>("ready");
  const [error, setError] = useState<{ code: ErrorCode; msg: string; fix?: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [lowRaw, setLowRaw] = useState("");
  const [highRaw, setHighRaw] = useState("");
  const [live, setLive] = useState<Live>({ midi: null, hz: null, lowestMidi: null, highestMidi: null });
  const [answer, setAnswer] = useState<RangeAnswer | null>(null);
  const [heldCount, setHeldCount] = useState<number | null>(null);
  const [capped, setCapped] = useState(false);
  const [analysedSeconds, setAnalysedSeconds] = useState(0);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<"read" | "track">("read");
  const [dragging, setDragging] = useState(false);
  const [a4, setA4] = useState(440);

  const trackerRef = useRef<SustainTracker | null>(null);
  const audioRef = useRef<{ ctx: AudioContext; stream: MediaStream; raf: number } | null>(null);
  const startedAtRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lowInputRef = useRef<HTMLInputElement>(null);
  const highInputRef = useRef<HTMLInputElement>(null);

  const stopMic = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      window.cancelAnimationFrame(audio.raf);
      for (const track of audio.stream.getTracks()) track.stop();
      void audio.ctx.close().catch(() => undefined);
      audioRef.current = null;
    }
    const tracker = trackerRef.current;
    if (!tracker || tracker.lowestMidi == null || tracker.highestMidi == null || tracker.heldCount === 0) {
      setPhase("error");
      setError({ code: "no-notes", msg: t.noNotesHeld });
      return;
    }
    setAnswer(analyseRange(tracker.lowestMidi, tracker.highestMidi));
    track("task_complete", { tool: "vocal-range-test", mode: "microphone" });
    setHeldCount(tracker.heldCount);
    setPhase("result");
    setError(null);
  }, [t]);

  const startMic = useCallback(() => {
    track("task_start", { tool: "vocal-range-test", mode: "microphone" });
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setPhase("error");
      setError({ code: "mic-unsupported", msg: t.micUnsupported, fix: t.micDeniedFallback });
      return;
    }
    navigator.mediaDevices
      .getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      .then((stream) => {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        void ctx.resume().catch(() => undefined);
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        const tracker = createSustainTracker();
        trackerRef.current = tracker;
        startedAtRef.current = performance.now();
        setLive({ midi: null, hz: null, lowestMidi: null, highestMidi: null });
        setPhase("listening");
        const loop = () => {
          if (audioRef.current === null) return;
          analyser.getFloatTimeDomainData(buf);
          const reading = detectPitch(buf, ctx.sampleRate);
          feedFrame(tracker, reading, a4);
          setLive({
            midi: tracker.currentMidi,
            hz: tracker.currentHz,
            lowestMidi: tracker.lowestMidi,
            highestMidi: tracker.highestMidi,
          });
          if (performance.now() - startedAtRef.current > MAX_LISTEN_MS) {
            stopMic();
            return;
          }
          audioRef.current.raf = window.requestAnimationFrame(loop);
        };
        audioRef.current = { ctx, stream, raf: window.requestAnimationFrame(loop) };
      })
      .catch(() => {
        setPhase("error");
        setError({ code: "mic-denied", msg: t.micDenied, fix: t.micDeniedFallback });
      });
  }, [a4, stopMic, t]);

  const stopEverything = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      window.cancelAnimationFrame(audio.raf);
      for (const track of audio.stream.getTracks()) track.stop();
      void audio.ctx.close().catch(() => undefined);
      audioRef.current = null;
    }
  }, []);

  useEffect(() => stopEverything, [stopEverything]);

  // Mode switches only set state. The teardown (stop the mic, reset the
  // sustain tracker) runs in the effect below, after commit — never inside
  // the event that changed the mode, so it cannot tear the tree down while
  // a file-input change on the same event turn is still in flight (a
  // remount mid-event clears input.files and loses the chosen recording).
  const switchMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setPhase("ready");
    setError(null);
    setAnswer(null);
    setHeldCount(null);
    setLive({ midi: null, hz: null, lowestMidi: null, highestMidi: null });
    setProgress(0);
  };

  useEffect(() => {
    stopEverything();
    if (trackerRef.current) resetSustain(trackerRef.current);
  }, [mode, stopEverything]);

  // A recording accepted while another mode is active moves the tool to
  // upload mode after commit, so the chosen file is analysed, not dropped.
  useEffect(() => {
    if (file && mode !== "upload") setMode("upload");
  }, [file, mode]);

  const acceptFile = (candidate: File | null | undefined) => {
    setError(null);
    if (!candidate) return;
    if (candidate.size > MAX_UPLOAD_BYTES) {
      setError({ code: "too-large", msg: formatMessage(t.uploadTooLarge, { limit: MAX_UPLOAD_MB }) });
      setFile(null);
      return;
    }
    setFile(candidate);
  };

  const runUpload = useCallback(() => {
    if (!file) return;
    track("task_start", { tool: "vocal-range-test", mode: "upload" });
    setError(null);
    setPhase("analysing");
    setStage("read");
    setProgress(0);
    const tracker = createSustainTracker();
    trackerRef.current = tracker;
    analyseRecording(file, {
      a4,
      maxSeconds: 120,
      onProgress: (fraction, nextStage) => {
        setProgress(fraction);
        setStage(nextStage);
      },
    })
      .then((result) => {
        if (result.lowestMidi == null || result.highestMidi == null || result.heldCount === 0) {
          setPhase("error");
          setError({ code: "no-notes", msg: t.noNotesHeld });
          return;
        }
        setCapped(result.capped);
        setAnalysedSeconds(result.secondsAnalysed);
        setAnswer(analyseRange(result.lowestMidi, result.highestMidi));
        track("task_complete", { tool: "vocal-range-test", mode: "upload" });
        setHeldCount(result.heldCount);
        setPhase("result");
      })
      .catch(() => {
        setPhase("error");
        setError({ code: "undecodable", msg: t.uploadUndecodable });
      });
  }, [a4, file, t]);

  const computeManual = useCallback(() => {
    track("task_start", { tool: "vocal-range-test", mode: "manual" });
    const loRaw = lowRaw.trim();
    const hiRaw = highRaw.trim();
    const lo = parseNote(loRaw);
    const hi = parseNote(hiRaw);
    if (!loRaw) {
      setPhase("error");
      setError({ code: "enter-both", msg: t.enterBothNotes });
      lowInputRef.current?.focus();
      return;
    }
    if (lo == null) {
      setPhase("error");
      setError({ code: "not-a-note", msg: formatMessage(t.errorNotANote, { raw: loRaw }) });
      lowInputRef.current?.focus();
      return;
    }
    if (!hiRaw) {
      setPhase("error");
      setError({ code: "enter-both", msg: t.enterBothNotes });
      highInputRef.current?.focus();
      return;
    }
    if (hi == null) {
      setPhase("error");
      setError({ code: "not-a-note", msg: formatMessage(t.errorNotANote, { raw: hiRaw }) });
      highInputRef.current?.focus();
      return;
    }
    if (hi <= lo) {
      setPhase("error");
      setError({ code: "inverted", msg: t.errorInverted });
      highInputRef.current?.focus();
      return;
    }
    setAnswer(analyseRange(lo, hi));
    track("task_complete", { tool: "vocal-range-test", mode: "manual" });
    setHeldCount(null);
    setError(null);
    setPhase("result");
  }, [highRaw, lowRaw, t]);

  const retest = useCallback(() => {
    setAnswer(null);
    setHeldCount(null);
    setError(null);
    setLive({ midi: null, hz: null, lowestMidi: null, highestMidi: null });
    setProgress(0);
    setCapped(false);
    if (trackerRef.current) resetSustain(trackerRef.current);
    setPhase("ready");
  }, []);

  const manualReady = parseNote(lowRaw.trim()) != null && parseNote(highRaw.trim()) != null;
  const manualTouched = lowRaw.trim() !== "" || highRaw.trim() !== "";
  const notesState = manualReady ? "full" : "partial";
  // P17: typed notes are input the tool can read, so the button stays pressable and the
  // press answers with the precise error; only an untouched form waits (aria-disabled).
  const notReady = (mode === "upload" && !file) || (mode === "manual" && !manualTouched);
  const busy = phase === "analysing";
  const primaryPressed = () => {
    if (phase === "result") {
      retest();
      return;
    }
    if (phase === "listening") {
      stopMic();
      return;
    }
    if (busy) return;
    if (mode === "mic") startMic();
    else if (mode === "upload") {
      if (!file) fileInputRef.current?.click();
      else runUpload();
    } else if (mode === "manual") computeManual();
  };

  const resultSummary = answer
    ? `${answer.lowName} – ${answer.highName} · ${answer.spanSemitones} · ${answer.voiceType}`
    : undefined;

  return (
    <PaywallMoments>
          <section
        id="tool"
        className="vt-stage"
        data-capability="vocal-range-test"
        data-operation="vocal-range-test"
        data-mode={mode}
        data-state={phase}
        data-hasfile={file ? "yes" : "no"}
        data-notes={mode === "manual" ? notesState : undefined}
        data-error-code={error?.code}
        aria-label={t.toolAriaLabel}
      >
        <div className="vt-head">
          <KeyboardStrip
            low={phase === "listening" ? live.lowestMidi : answer?.lowMidi ?? null}
            high={phase === "listening" ? live.highestMidi : answer?.highMidi ?? null}
            comfortLow={answer ? parseNote(answer.comfortLowName) : null}
            comfortHigh={answer ? parseNote(answer.comfortHighName) : null}
            liveNote={live.midi}
            showLive={phase === "listening"}
          />
        </div>
        <div className="vt-body">
          <div className="vt-part">
            <div className="mode-field">
              <label className="control-label" htmlFor="mode">
                {t.testWithLabel}
              </label>
              <select
                id="mode"
                className="field-select"
                data-tool-input="mode"
                value={mode}
                onChange={(event) => switchMode(event.target.value as Mode)}
              >
                <option value="mic">{t.modeMic}</option>
                <option value="upload">{t.modeUpload}</option>
                <option value="manual">{t.modeManual}</option>
              </select>
            </div>

            {mode === "mic" ? (
              <p className="mic-instruct">{phase === "listening" ? t.listeningLine : t.micInstruct}</p>
            ) : null}

            {mode === "upload" ? (
              <div>
                <div
                  className={`dropzone${dragging ? " dragover" : ""}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    acceptFile(event.dataTransfer.files?.[0]);
                  }}
                >
                  <p className="drop-file">{file ? file.name : t.uploadHeading}</p>
                  <p className="drop-hint">
                    {formatMessage(t.uploadHint, { limit: MAX_UPLOAD_MB })}
                  </p>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={(event) => {
                      event.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                  >
                    {t.chooseRecording}
                  </button>
                </div>
              </div>
            ) : null}

            {mode === "manual" ? (
              <fieldset className="note-row">
                <legend className="visually-hidden">{t.manualHeading}</legend>
                <div className="note-field">
                  <label htmlFor="lowest-note">{t.lowestNoteLabel}</label>
                  <input
                    ref={lowInputRef}
                    id="lowest-note"
                    type="text"
                    data-tool-input="lowest-note"
                    value={lowRaw}
                    autoComplete="off"
                    placeholder={t.placeholderLow}
                    onChange={(event) => {
                      setLowRaw(event.target.value);
                      setError(null);
                      if (phase === "error") setPhase("ready");
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        computeManual();
                      }
                    }}
                  />
                </div>
                <div className="note-field">
                  <label htmlFor="highest-note">{t.highestNoteLabel}</label>
                  <input
                    ref={highInputRef}
                    id="highest-note"
                    type="text"
                    data-tool-input="highest-note"
                    value={highRaw}
                    autoComplete="off"
                    placeholder={t.placeholderHigh}
                    onChange={(event) => {
                      setHighRaw(event.target.value);
                      setError(null);
                      if (phase === "error") setPhase("ready");
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        computeManual();
                      }
                    }}
                  />
                </div>
              </fieldset>
            ) : null}

            {/* One file input for the tool's whole life: never unmounted or
                reset by a mode change, so a chosen recording survives in
                input.files and in state (setFile) until analysis reads it. */}
            <input
              ref={fileInputRef}
              id="recording"
              type="file"
              accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac,.webm"
              className="visually-hidden"
              onChange={(event) => acceptFile(event.target.files?.[0])}
            />
            <div className="capability-actions">
              <button
                type="button"
                className="tool-primary primary"
                aria-disabled={notReady || busy || undefined}
                onClick={primaryPressed}
              >
                <span className="lbl lbl-mic-start">{t.startMic}</span>
                <span className="lbl lbl-mic-stop">{t.stopMic}</span>
                <span className="lbl lbl-up-notready">{t.analyseNotReady}</span>
                <span className="lbl lbl-up-ready">{t.analyseRecording}</span>
                <span className="lbl lbl-up-working">{t.analysingButton}</span>
                <span className="lbl lbl-man-notready">{t.enterBothNotes}</span>
                <span className="lbl lbl-man-ready">{t.computeRange}</span>
                <span className="lbl lbl-again">{t.testAgain}</span>
              </button>
            </div>
            <p className="privacy-line">{t.toolPrivacyLine}</p>

            {error ? (
              <div className="alert error" role="alert" data-error-code={error.code}>
                <p className="title">{error.msg}</p>
                {error.fix ? <p>{error.fix}</p> : null}
                {error.code === "mic-denied" || error.code === "mic-unsupported" ? (
                  <p className="alert-links">
                    <button type="button" className="quiet-link" onClick={() => switchMode("upload")}>
                      {t.uploadHeading}
                    </button>
                    <button type="button" className="quiet-link" onClick={() => switchMode("manual")}>
                      {t.manualHeading}
                    </button>
                  </p>
                ) : null}
              </div>
            ) : null}

            <details className="more">
              <summary>{t.moreOptions}</summary>
              <div className="more-body">
                <div className="note-field">
                  <label htmlFor="a4">{t.tuningLabel}</label>
                  <select
                    id="a4"
                    className="field-select"
                    value={a4}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setA4(next);
                      if (audioRef.current === null && trackerRef.current) resetSustain(trackerRef.current);
                    }}
                  >
                    {A4_OPTIONS.map((hz) => (
                      <option key={hz} value={hz}>
                        A4 = {hz} Hz
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </details>
          </div>

          <div className="vt-part result-side" aria-live="polite">
            {phase === "listening" ? (
              <div className="live-panel">
                <p className="live-status">{t.listeningLine}</p>
                <p className="live-note">
                  {live.midi != null && live.hz != null
                    ? formatMessage(t.liveNow, {
                        note: noteName(Math.round(live.midi)),
                        hz: Math.round(live.hz),
                      })
                    : t.liveNothingYet}
                </p>
                <p className="live-bound">
                  {live.lowestMidi != null
                    ? formatMessage(t.liveLowest, { note: noteName(Math.round(live.lowestMidi)) })
                    : formatMessage(t.liveLowest, { note: "—" })}
                </p>
                <p className="live-bound">
                  {live.highestMidi != null
                    ? formatMessage(t.liveHighest, { note: noteName(Math.round(live.highestMidi)) })
                    : formatMessage(t.liveHighest, { note: "—" })}
                </p>
                <KeyboardStrip
                  low={live.lowestMidi}
                  high={live.highestMidi}
                  liveNote={live.midi}
                  showLive
                />
              </div>
            ) : null}

            {phase === "analysing" ? (
              <div
                className="progress-line"
                role="progressbar"
                aria-valuenow={Math.round(progress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <p>{file ? formatMessage(t.analysing, { name: file.name }) : t.analysingButton}</p>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }} />
                </div>
                <p className="stage-line">{stage === "read" ? t.stageRead : t.stageTrack}</p>
              </div>
            ) : null}

            {phase === "result" && answer ? (
              <>
                <RangeResult answer={answer} heldCount={heldCount} t={t} offer={offer} />
                {capped ? (
                  <p className="vt-line">
                    {formatMessage(t.uploadCapped, { analysed: Math.round(analysedSeconds) })}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </section>
    </PaywallMoments>
  );
}
