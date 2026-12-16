"use client";

// The result bay both range tools share: the measured span set large, the
// counts and the hedged voice-type estimate, the comfortable zone, the
// keyboard strip with the span lit, the downloadable result card and the
// compare panel — and, at the result moment, the entry plan's OfferCard.

import { useState } from "react";
import { track } from "@/lib/shipsite-events";
import { OfferCard, offerIsShowable } from "@/components/Paywall";
import type { PaywallOffer } from "@/components/Paywall";
import { ENTRY_OFFER } from "@/lib/offer";
import { COMPARE_SINGERS, rangeCardSvg, type SingerSpan } from "./range-shared";
import { KeyboardStrip } from "./KeyboardStrip";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { parseNote } from "@/lib/range";

/** Structurally, what analyseRange returns — any compatible object renders. */
export type RangeAnswerData = {
  lowName: string;
  highName: string;
  lowMidi: number;
  highMidi: number;
  spanSemitones: string;
  spanOctaves: string;
  voiceType: string;
  comfortLowName: string;
  comfortHighName: string;
  /** Present when analyseRange produced it; the hedged passaggio hint. */
  passaggio?: { primo: string; secondo: string } | null;
};

type Props = {
  answer: RangeAnswerData;
  /** Steady notes the microphone test held; null on the manual/calculator path. */
  heldCount: number | null;
  t: UiStrings;
  offer?: PaywallOffer | null;
  /** On the voice-type page the hedged type estimate leads the result, ahead of the figures. */
  emphasis?: "voice-type";
};

export function RangeResult({ answer, heldCount, t, offer, emphasis }: Props) {
  const [compare, setCompare] = useState(false);
  const comfortLow = parseNote(answer.comfortLowName);
  const comfortHigh = parseNote(answer.comfortHighName);

  const downloadCard = () => {
    const svg = rangeCardSvg(answer);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `vocal-range-${answer.lowName.replace("#", "s")}-${answer.highName.replace("#", "s")}.svg`;
    document.body.appendChild(a);
    a.click();
    track("export", { format: "svg" });
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const relation = (s: SingerSpan): string => {
    if (answer.lowMidi >= s.lowMidi && answer.highMidi <= s.highMidi) return t.compareCovers;
    if (answer.lowMidi <= s.highMidi && answer.highMidi >= s.lowMidi) return t.compareOverlaps;
    return t.compareOutside;
  };

  const typeLine = (
    <p className={emphasis === "voice-type" ? "vt-line vt-line-lead" : "vt-line"}>
      {formatMessage(t.voiceTypeLine, { type: answer.voiceType })}
    </p>
  );

  return (
    <div className="result-body">
      {emphasis === "voice-type" ? typeLine : null}
      <div className="result-figures">
        <div className="result-cell">
          <span className="k">{t.lowestNoteLabel}</span>
          <span className="v">{answer.lowName}</span>
        </div>
        <div className="result-cell">
          <span className="k">{t.highestNoteLabel}</span>
          <span className="v">{answer.highName}</span>
        </div>
      </div>
      <p className="range-sub">
        {t.spanLabel}: {answer.spanSemitones} · {answer.spanOctaves}
      </p>
      {emphasis !== "voice-type" ? typeLine : null}
      <p className="vt-line">
        {t.comfortLabel}: <strong>{answer.comfortLowName} – {answer.comfortHighName}</strong> ({t.comfortSuffix}).
      </p>
      {answer.passaggio ? (
        <p className="vt-line">
          <strong>{t.passaggioLabel}:</strong>{" "}
          {formatMessage(t.passaggioLine, { primo: answer.passaggio.primo, secondo: answer.passaggio.secondo })}
        </p>
      ) : null}
      {heldCount != null ? (
        <p className="vt-line">
          {formatMessage(t.notesSungLine, {
            low: answer.lowName,
            high: answer.highName,
            count: heldCount,
          })}
        </p>
      ) : null}
      <KeyboardStrip low={answer.lowMidi} high={answer.highMidi} comfortLow={comfortLow} comfortHigh={comfortHigh} />
      <div className="result-actions">
        <button type="button" className="quiet-link" data-shipsite-export="svg" onClick={downloadCard}>
          {t.downloadCard}
        </button>
        <button
          type="button"
          className="quiet-link"
          aria-expanded={compare}
          aria-controls="compare-panel"
          onClick={() => setCompare((open) => !open)}
        >
          {t.compareSingers}
        </button>
      </div>
      {compare ? (
        <div id="compare-panel" className="compare-panel">
          <p className="compare-intro">{t.compareIntro}</p>
          <table className="data">
            <thead>
              <tr>
                <th scope="col">{t.compareColSinger}</th>
                <th scope="col">{t.compareColSpan}</th>
                <th scope="col">{t.compareColFit}</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE_SINGERS.map((s) => (
                <tr key={s.name}>
                  <td>{s.name}</td>
                  <td>{s.span}</td>
                  <td>
                    {relation(s)} —{" "}
                    <a href={s.sourceHref} target="_blank" rel="noopener">
                      {s.source}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {offerIsShowable(offer) ? (
        <>
          <OfferCard
            moment="result"
            offer={offer}
            title={t.paywallTitle}
            bullets={[t.paywallBullet1, t.paywallBullet2, t.paywallBullet3]}
          />
          <p className="vt-line">
            <a className="quiet-link" href={ENTRY_OFFER.secondaryHref}>
              {t.paywallSecondary}
            </a>
          </p>
        </>
      ) : null}
    </div>
  );
}
