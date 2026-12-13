"use client";

import { track } from "@/lib/shipsite-events";

import { useState, type ChangeEvent } from "react";
import { computeFromNotes, type RangeAnswer } from "@/lib/range";
import type { PaywallOffer } from "@/components/Paywall";
import { uiStringsFor, formatMessage } from "@/lib/ui-strings";
import { RangeResult } from "./RangeResult";

type Props = { t: ReturnType<typeof uiStringsFor>; offer: PaywallOffer; id?: string };

/** The two-note calculator: type the lowest and highest note, read the same range card the mic test gives. */
export function CalculatorTool({ t, offer, id }: Props) {
  const [low, setLow] = useState("A2");
  const [high, setHigh] = useState("G4");
  const [answer, setAnswer] = useState<RangeAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = low.trim().length > 0 && high.trim().length > 0;

  function onChangeLow(e: ChangeEvent<HTMLInputElement>) {
    setLow(e.target.value);
    setError(null);
  }
  function onChangeHigh(e: ChangeEvent<HTMLInputElement>) {
    setHigh(e.target.value);
    setError(null);
  }

  function compute() {
    if (!ready) {
      if (!low.trim()) document.getElementById("calc-lowest-note")?.focus();
      else document.getElementById("calc-highest-note")?.focus();
      return;
    }
    track("task_start", { tool: "note-range-calculator" });
    const out = computeFromNotes(low, high);
    if (out.ok) {
      setAnswer(out.answer);
      track("task_complete", { tool: "note-range-calculator" });
      setError(null);
    } else {
      setAnswer(null);
      track("task_error", { tool: "note-range-calculator", reason: out.error });
      setError(out.error === "inverted" ? t.errorInverted : formatMessage(t.errorNotANote, { raw: out.badRaw ?? "" }));
    }
  }

  return (
    <section
      className="calc-tool"
      id={id}
      data-capability="note-range-calculator"
      data-operation="tool-spec"
      data-state={answer ? "result" : error ? "error" : "idle"}
      aria-label={t.calcAria}
    >
      <div className="calc-body" data-split={answer ? "" : undefined}>
        <div className="calc-part">
          <p className="calc-instruct">{t.calcInstruct}</p>
          <div className="note-row">
            <div className="note-field">
              <label htmlFor="calc-lowest-note">{t.lowestNoteLabel}</label>
              <input
                id="calc-lowest-note"
                className="field-input"
                data-tool-input="low"
                type="text"
                inputMode="text"
                autoComplete="off"
                placeholder={t.placeholderLow}
                value={low}
                onChange={onChangeLow}
              />
            </div>
            <div className="note-field">
              <label htmlFor="calc-highest-note">{t.highestNoteLabel}</label>
              <input
                id="calc-highest-note"
                className="field-input"
                data-tool-input="high"
                type="text"
                inputMode="text"
                autoComplete="off"
                placeholder={t.placeholderHigh}
                value={high}
                onChange={onChangeHigh}
              />
            </div>
          </div>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="ss-action capability-actions">
            <button
              type="button"
              className="btn btn-primary primary"
              aria-disabled={!ready}
              onClick={compute}
            >
              {ready ? t.calcCompute : t.enterBothNotes}
            </button>
          </div>
          <p className="privacy-line">{t.calcPrivacyLine}</p>
        </div>
        {answer ? (
          <div className="calc-part result" data-tool-output aria-live="polite">
            <RangeResult answer={answer} heldCount={null} t={t} offer={offer} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
