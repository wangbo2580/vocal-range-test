// The little piano strip both range tools share: one key per semitone from
// C2 to C6, black keys narrow and tall, the visitor's measured band lit warm,
// the comfortable zone lit sage, and the note sounding right now lit
// brightest. The readout beside it names the same notes in words, so the
// whole figure is hidden from assistive tech.

import { whiteKeys, keyIsBlack } from "./range-shared";

const STRIP_LOW = 36; // C2
const STRIP_HIGH = 84; // C6

export function KeyboardStrip({
  low,
  high,
  comfortLow,
  comfortHigh,
  liveNote,
  showLive = false,
}: {
  /** The measured (or so-far) band's ends, lit warm. Null before anything is measured. */
  low?: number | null;
  high?: number | null;
  comfortLow?: number | null;
  comfortHigh?: number | null;
  /** The note sounding right now, lit only while the mic test listens. */
  liveNote?: number | null;
  showLive?: boolean;
}) {
  const keys = whiteKeys(STRIP_LOW, STRIP_HIGH);
  return (
    <figure className="kb" aria-hidden="true">
      <div className="kb-keys">
        {keys.map((m) => {
          const inBand = low != null && high != null && m >= Math.floor(low) && m <= Math.ceil(high);
          const inComfort =
            comfortLow != null && comfortHigh != null && m >= Math.floor(comfortLow) && m <= Math.ceil(comfortHigh);
          const live = showLive && liveNote != null && Math.abs(m - liveNote) < 0.5;
          const lit = live ? undefined : inComfort ? "comfort" : inBand ? "" : undefined;
          return (
            <span
              key={m}
              className={`k${keyIsBlack(m) ? " black" : ""}`}
              {...(lit !== undefined ? { "data-lit": lit } : {})}
              {...(live ? { "data-live": "" } : {})}
            />
          );
        })}
      </div>
      <div className="kb-oct" aria-hidden="true">
        <span>C2</span>
        <span>C3</span>
        <span>C4</span>
        <span>C5</span>
        <span>C6</span>
      </div>
    </figure>
  );
}
