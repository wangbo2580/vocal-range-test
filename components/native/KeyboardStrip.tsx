// The little piano strip both range tools share: one white key per white
// semitone from C2 to C6, the black keys sitting on the boundaries between
// them, the visitor's measured band lit warm, the comfortable zone lit sage,
// and the note sounding right now lit brightest. The readout beside it names
// the same notes in words, so the whole figure is hidden from assistive tech.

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
  const whites = whiteKeys(STRIP_LOW, STRIP_HIGH);
  const total = whites.length;
  const blacks: { midi: number; idx: number }[] = [];
  for (let m = STRIP_LOW; m <= STRIP_HIGH; m++) {
    if (!keyIsBlack(m)) continue;
    blacks.push({ midi: m, idx: whiteKeys(STRIP_LOW, m).length });
  }
  const litOf = (m: number): { lit?: string; live?: boolean } => {
    const isLive = showLive && liveNote != null && Math.abs(m - liveNote) < 0.5;
    if (isLive) return { live: true };
    const inComfort = comfortLow != null && comfortHigh != null && m >= Math.floor(comfortLow) && m <= Math.ceil(comfortHigh);
    const inBand = low != null && high != null && m >= Math.floor(low) && m <= Math.ceil(high);
    if (inComfort) return { lit: "comfort" };
    if (inBand) return { lit: "" };
    return {};
  };
  const key = (m: number, cls: string, style?: { left: string }) => {
    const { lit, live } = litOf(m);
    return (
      <span
        key={m}
        className={cls}
        {...(style ? { style } : {})}
        {...(lit !== undefined ? { "data-lit": lit } : {})}
        {...(live ? { "data-live": "" } : {})}
      />
    );
  };
  return (
    <figure className="kb" aria-hidden="true">
      <div className="kb-keys">
        {whites.map((m) => key(m, "k"))}
        {blacks.map((b) => key(b.midi, "k black", { left: `calc((100% - ${(total - 1) * 2}px) * ${b.idx} / ${total} + ${b.idx * 2}px)` }))}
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
