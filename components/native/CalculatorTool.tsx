"use client";

import { useState, type ChangeEvent } from "react";
import { computeFromNotes, type RangeAnswer } from "@/lib/range";
import type { PaywallOffer } from "@/components/Paywall";
import { uiStringsFor, formatMessage } from "@/lib/ui-strings";
import { RangeResult } from "./RangeResult";

type Props = { t: ReturnType<typeof uiStringsFor>; offer: PaywallOffer; id?: string };

const NOTE_LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
/** Every natural note from C2 to C7, low to high: the two lists the visitor picks from. */
const NOTE_OPTIONS: string[] = [];
for (let octave = 2; octave <= 7; octave += 1) {
  for (const letter of NOTE_LETTERS) NOTE_OPTIONS.push(`${letter}${octave}`);
}
const DEFAULT_LOW = "A2";
const DEFAULT_HIGH = "D4";

/** The two-note calculator: pick your lowest and highest note, read the same range card the mic test gives. No microphone needed. */
export function CalculatorTool({ t, offer, id = "hand-calculator" }: Props) {
  const [low, setLow] = useState(DEFAULT_LOW);
  const [high, setHigh] = useState(DEFAULT_HIGH);
  const [answer, setAnswer] = useState<RangeAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  function run(lowNote: string, highNote: string) {
    const out = computeFromNotes(lowNote, highNote);
    if (out.ok) {
      setAnswer(out.answer);
      setError(null);
      setErrorCode(null);
    } else {
      setAnswer(null);
      setErrorCode(out.error === "inverted" ? "inverted" : "not-a-note");
      setError(out.error === "inverted" ? t.errorInverted : formatMessage(t.errorNotANote, { raw: out.badRaw ?? "" }));
    }
  }

  function pick(which: "low" | "high", event: ChangeEvent<HTMLSelectElement>) {
    const next = event.target.value;
    const lowNote = which === "low" ? next : low;
    const highNote = which === "high" ? next : high;
    if (which === "low") setLow(next);
    else setHigh(next);
    run(lowNote, highNote);
  }

  return (
    <section
      className="calc-tool"
      id={id}
      data-capability="manual-range-calculator"
      data-operation="manual-range-calculator"
      data-state={answer ? "result" : error ? "error" : "idle"}
      aria-label={t.calcAria}
    >
      <div className="calc-body" data-split={answer ? "" : undefined}>
        <div className="calc-part">
          <p className="calc-instruct">{t.calcInstruct}</p>
          <div className="note-row">
            <div className="note-field">
              <label htmlFor="calc-lowest-note">{t.lowestNoteLabel}</label>
              <select
                id="calc-lowest-note"
                className="field-select"
                data-tool-input="lowest-note"
                value={low}
                onChange={(event) => pick("low", event)}
              >
                {NOTE_OPTIONS.map((note) => (
                  <option key={note} value={note}>
                    {note}
                  </option>
                ))}
              </select>
            </div>
            <div className="note-field">
              <label htmlFor="calc-highest-note">{t.highestNoteLabel}</label>
              <select
                id="calc-highest-note"
                className="field-select"
                data-tool-input="highest-note"
                value={high}
                onChange={(event) => pick("high", event)}
              >
                {NOTE_OPTIONS.map((note) => (
                  <option key={note} value={note}>
                    {note}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {error ? (
            <p className="error" role="alert" data-error-code={errorCode}>
              {error}
            </p>
          ) : null}
          <div className="ss-action capability-actions">
            <button type="button" className="btn btn-primary primary" onClick={() => run(low, high)}>
              {t.calcCompute}
            </button>
          </div>
          <p className="privacy-line">{t.calcPrivacyLine}</p>
        </div>
        {answer ? (
          <div className="calc-part result">
            <RangeResult answer={answer} heldCount={null} t={t} offer={offer} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
