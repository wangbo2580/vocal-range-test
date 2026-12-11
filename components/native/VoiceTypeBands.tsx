// The voice-type chart drawn in the key-strip language: each operatic voice
// type's range drawn as a lit band across the same C2–C6 strip the test lights
// up, from the frozen copy's own figures. The figures render as text beside
// each band so the page still carries every cell of the approved table; the
// checked date is stated once under the grid. Bands use the same sage as the
// comfortable zone on the tool's strip, so the amber stays the button's alone.

type BandRow = { cells: string[] };

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const LOW = 36; // C2
const HIGH = 84; // C6

function midiOf(note: string): number | null {
  const m = /^\s*([A-Ga-g])([#b]?)(-?\d+)\s*$/.exec(note);
  if (!m) return null;
  let i = NAMES.indexOf(m[1].toUpperCase());
  if (i < 0) return null;
  if (m[2] === "#") i += 1;
  if (m[2] === "b") i -= 1;
  return i + 12 * (Number(m[3]) + 1);
}

function bandOf(range: string): { left: number; width: number } | null {
  const m = /^([A-G]#?\d+)\s+to\s+([A-G]#?\d+)$/.exec(range.trim());
  if (!m) return null;
  const lo = midiOf(m[1]);
  const hi = midiOf(m[2]);
  if (lo === null || hi === null || hi < lo) return null;
  return {
    left: ((lo - LOW) / (HIGH - LOW)) * 100,
    width: ((hi - lo + 1) / (HIGH - LOW)) * 100,
  };
}

export function VoiceTypeBands({
  rows,
  checkedAt,
}: {
  rows: readonly BandRow[];
  checkedAt?: string;
}) {
  const date = checkedAt
    ? new Date(`${checkedAt}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : null;
  return (
    <div className="vt-bands-wrap">
      <ul className="vt-bands">
        {rows.map((row) => {
          const [name, range, span] = row.cells;
          const band = range ? bandOf(range) : null;
          return (
            <li key={name} className="vt-band-row">
              <div className="vt-band-meta">
                <strong>{name}</strong>
                <span>{range}</span>
                <span>{span}</span>
              </div>
              <div className="vt-band-track" aria-hidden="true">
                <i className="vt-tick" style={{ left: "25%" }} />
                <i className="vt-tick" style={{ left: "50%" }} />
                <i className="vt-tick" style={{ left: "75%" }} />
                {band ? (
                  <span
                    className="vt-band-lit"
                    style={{ left: `${band.left}%`, width: `${band.width}%` }}
                  />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="vt-band-scale" aria-hidden="true">
        <span>C2</span>
        <span>C3</span>
        <span>C4</span>
        <span>C5</span>
        <span>C6</span>
      </div>
      <p className="vt-band-note">
        Checked against the linked source
        {date ? (
          <>
            {", "}
            <time dateTime={checkedAt}>{date}</time>
          </>
        ) : null}
        .
      </p>
    </div>
  );
}
