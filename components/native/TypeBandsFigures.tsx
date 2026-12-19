import { useMemo } from "react";

// The two figures the vocal type test page draws from its own table: the
// example reading against the alto and mezzo-soprano bands, and the six
// bands on one scale so their overlap shows. Pure code, no image: every
// end note is read from the copy's table, so a corrected table corrects
// the figures with it.

const SEMIS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "E2", "C5" → MIDI number. */
export function noteMidi(name: string): number | null {
  const m = name.trim().match(/^([A-G])([#b♯♭]?)(-?\d)$/);
  if (!m) return null;
  const base = SEMIS[m[1]] + (m[2] === "#" || m[2] === "♯" ? 1 : m[2] ? -1 : 0);
  return base + (Number(m[3]) + 1) * 12;
}

const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
function noteName(midi: number): string {
  return `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

const left = (lo: number, hi: number, midi: number) => `${(((midi - lo) / (hi - lo)) * 100).toFixed(2)}%`;
const width = (lo: number, hi: number, a: number, b: number) => `${(((b - a) / (hi - lo)) * 100).toFixed(2)}%`;

const EX_LOW = 48; // C3
const EX_HIGH = 81; // A5
const ex = (m: number) => left(EX_LOW, EX_HIGH, m);

/** The example reading G3–C5 against the alto and mezzo-soprano bands: one lane each, same scale. */
export function ExampleBandsFigure({ rows }: { rows: readonly { name: string; low: string; high: string }[] }) {
  const lo = 48; // C3
  const hi = 81; // A5
  const pick = (name: string) => rows.find((r) => r.name === name);
  const alto = pick("Alto");
  const mezzo = pick("Mezzo-soprano");
  type Lane = { name: string; low: number; high: number; kind: string };
  const band = (name: string, label: string): Lane | null => {
    const r = pick(name);
    if (!r) return null;
    const a = noteMidi(r.low);
    const b = noteMidi(r.high);
    return a != null && b != null ? { name: label, low: a, high: b, kind: "" } : null;
  };
  const lanes = [band("Alto", "Alto band"), band("Mezzo-soprano", "Mezzo band"), { name: "Your reading", low: 55, high: 72, kind: " is-you" } as Lane].filter(
    (l): l is Lane => l != null,
  );
  return (
    <figure className="vt-bands ss-container">
      <div
        className="vt-bands-track"
        role="img"
        aria-label={`Strip diagram: the example reading G3 to C5 sits inside the alto band ${alto?.low ?? "G3"} to ${alto?.high ?? "E5"} and overlaps the mezzo-soprano band ${mezzo?.low ?? "A3"} to ${mezzo?.high ?? "A5"}.`}
      >
        {lanes.map((l) => (
          <div className="vt-band-row" key={l.name} aria-hidden="true">
            <span className="vt-band-name">{l.name}</span>
            <span className="vt-band-lane">
              <span className={`vt-band-bar${l.kind}`} style={{ left: left(lo, hi, l.low), width: width(lo, hi, l.low, l.high) }}>
                <span className="vt-band-low">{noteName(l.low)}</span>
                <span className="vt-band-high">{noteName(l.high)}</span>
              </span>
            </span>
          </div>
        ))}
        <div className="vt-band-axis" aria-hidden="true">
          {[48, 60, 72, 81].map((m) => (
            <span className="vt-band-tick" key={m} style={{ left: left(lo, hi, m) }}>{noteName(m)}{m === 60 ? " · middle C" : ""}</span>
          ))}
        </div>
      </div>
      <figcaption>
        The example reading G3–C5 against the alto band G3–E5 and the mezzo-soprano band A3–A5: it lies inside
        both, which is why the two names are tied.
      </figcaption>
    </figure>
  );
}

type Band = { name: string; low: number; high: number };

/** The six voice-type bands of the copy's table, on one scale C2–C6. */
export function TypeBandsFigure({ rows }: { rows: readonly { name: string; low: string; high: string }[] }) {
  const bands = useMemo<Band[]>(
    () =>
      rows.flatMap((r) => {
        const low = noteMidi(r.low);
        const high = noteMidi(r.high);
        return low != null && high != null ? [{ name: r.name, low, high }] : [];
      }),
    [rows],
  );
  if (bands.length < 2) return null;
  const lo = 36; // C2
  const hi = 84; // C6
  const ticks = [48, 60, 72].map((m) => ({ m, left: left(lo, hi, m) }));
  return (
    <figure className="vt-bands ss-container">
      <div
        className="vt-bands-track"
        role="img"
        aria-label={`Chart: the six voice-type ranges on one scale from C2 to C6. ${bands
          .map((b) => `${b.name} ${noteName(b.low)} to ${noteName(b.high)}`)
          .join("; ")}. Neighbouring bands overlap.`}
      >
        {bands.map((b, i) => (
          <div className="vt-band-row" key={b.name} aria-hidden="true">
            <span className="vt-band-name">{b.name}</span>
            <span className="vt-band-lane">
              <span
                className="vt-band-bar"
                style={{ left: left(lo, hi, b.low), width: width(lo, hi, b.low, b.high) }}
              >
                <span className="vt-band-low">{noteName(b.low)}</span>
                <span className="vt-band-high">{noteName(b.high)}</span>
              </span>
            </span>
          </div>
        ))}
        <div className="vt-band-axis" aria-hidden="true">
          <span className="vt-band-tick" style={{ left: "0%" }}>C2</span>
          {ticks.map((t) => (
            <span className="vt-band-tick" key={t.m} style={{ left: t.left }}>{noteName(t.m)}{t.m === 60 ? " · middle C" : ""}</span>
          ))}
          <span className="vt-band-tick" style={{ left: "100%" }}>C6</span>
        </div>
      </div>
      <figcaption>
        The six ranges from the table on one scale, C2 to C6: neighbouring bands share notes, and the middle four
        overlap by several semitones.
      </figcaption>
    </figure>
  );
}
