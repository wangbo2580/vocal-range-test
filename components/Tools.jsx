import { useState, useEffect, useRef } from 'react'
import { note, play, listen, stop, cents, change } from './listen'
import { B, Pick, Pair, Keys, saveFile } from './UI'
export function Monitor() {
  const [target, lock] = useState(null),
    [value, read] = useState([]),
    [mode, set] = useState('Ready')
  const running = mode === 'Listening',
    [m, hz] = value,
    n = m ? Math.round(m) : null,
    d = m ? Math.round((m - (target ?? n)) * 100) : 0
  const pause = () => {
    stop()
    set('Paused')
  }
  useEffect(() => {
    const f = () => {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', f)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', f)
    }
  }, [])
  function start() {
    read([])
    set('Listening')
    listen({
      live: true,
      each: () => {},
      show: (m, h) => read([m, h]),
      fail: () => set('Check microphone access and retry'),
    })
  }
  return (
    <section className="surface utility">
      <div className="stack">
        <strong className="mini">
          {mode} · {target ? 'Target ' + note(target) : 'Nearest note'}
        </strong>
        <div className="readout">{n ? note(n) : '—'}</div>
        <p>{n ? hz.toFixed(1) + ' Hz · ' + cents(d) : 'Waiting for a steady note'}</p>
        <meter aria-label="Cents from target" min="-50" max="50" value={d} />
        <B main icon={running ? 'stop' : 'mic'} onClick={running ? pause : start}>
          {running ? 'Pause listening' : mode === 'Paused' ? 'Resume listening' : 'Start listening'}
        </B>
        <div className="row">
          <B disabled={!n && !target} onClick={() => lock(target ? null : n)}>
            {target ? 'Release the target' : 'Lock this note'}
          </B>
          {mode !== 'Ready' && (
            <B
              onClick={() => {
                stop()
                read([])
                lock(null)
                set('Ready')
              }}
            >
              Stop listening
            </B>
          )}
        </div>
        <p>Choose a target on the keyboard. Pause listening to hear it.</p>
      </div>
      <Keys
        now={target ?? n}
        hit={(n) => {
          lock(n)
          if (!running) {
            stop()
            play([n])
          }
        }}
      />
    </section>
  )
}
function Song({ practice }) {
  const [mine, set] = useState(practice || [48, 65]),
    [song, edit] = useState([50, 67]),
    [text, show] = useState(''),
    [label, type] = useState('')
  return (
    <div className="stack" onChange={() => show('')}>
      <h2>My comfortable notes</h2>
      <Pair range={mine} set={set} />
      <h2>Notes in this version</h2>
      <Pair range={song} set={edit} />
      <input
        className="song"
        placeholder="Song version (optional)"
        aria-label="Song version"
        value={label}
        maxLength={100}
        onChange={(e) => type(e.target.value)}
      />
      <p>Include the lowest verse and highest chorus notes. The key name alone won’t tell you both.</p>
      {mine[0] >= mine[1] || song[0] >= song[1] ? (
        <p>Choose a higher second note in each pair.</p>
      ) : (
        <B main onClick={() => show(change(mine, song))}>
          Find my key change
        </B>
      )}
      <p role="status">{text}</p>
      {text && (
        <B
          onClick={() =>
            saveFile(
              'song-key.txt',
              [
                label,
                'My range ' + mine.map(note).join(' – '),
                'Song ' + song.map(note).join(' – '),
                text,
              ].join('\n'),
            )
          }
        >
          Download my key change
        </B>
      )}
    </div>
  )
}
function Alto({ practice }) {
  const [line, pick] = useState(null),
    [heard, mark] = useState([])
  const parts = [
    [69, 72, 74, 77, 74, 72, 69],
    [62, 65, 69, 72, 69, 65, 62],
  ]
  function demo(i) {
    stop()
    play([...parts[i], ...parts[i]], 0.56)
    pick(i)
    mark([...new Set([...heard, i])])
  }
  return (
    <div className="stack">
      <h2>Alto 1 or Alto 2?</h2>
      <p>
        Alto 1 often takes the upper line. Alto 2 often takes the lower line. The split depends on the
        arrangement.
      </p>
      {parts.map((part, i) => (
        <div className="stack" key={i}>
          <strong>{part.map(note).join(' · ')} × 2</strong>
          <B main={!heard.length ? !i : !heard.includes(i)} icon="play" onClick={() => demo(i)}>
            Try the {i ? 'lower' : 'upper'} line
          </B>
          {practice && <p>{change(practice, [part[0], part[3]])}</p>}
        </div>
      ))}
      {line != null && (
        <B
          onClick={() => {
            stop()
            pick(null)
          }}
        >
          Stop playback
        </B>
      )}
      <p>
        Which phrase felt easier the second time? Compare both lines with your own music before choosing
        a part.
      </p>
      <a href="/song-key-for-my-voice/">Check a song’s key</a>
    </div>
  )
}
function Warm({ practice }) {
  const [l, h] = practice || [36, 77],
    [base, set] = useState(practice ? l : 55),
    [sec, time] = useState(0),
    [running, run] = useState(false),
    [small, compact] = useState(false)
  const remain = 300 - sec,
    elapsed = useRef(0),
    began = useRef(0)
  const step = Math.min(small ? 1 : 2, Math.floor((h - base) / 2)),
    phrase = step ? [base, base + step, base + 2 * step, base + step, base] : [base]
  const pattern = sec < 60 ? [base] : phrase
  function pause() {
    if (began.current) elapsed.current = Math.min(300000, performance.now() - began.current)
    began.current = 0
    stop()
    run(false)
  }
  useEffect(() => {
    if (!running) return
    let last = -1
    const tick = () => {
      const t = Math.floor((performance.now() - began.current) / 1000)
      time(Math.min(300, t))
      if (t >= 300) {
        pause()
        return
      }
      if (Math.floor(t / 6) !== last) {
        last = Math.floor(t / 6)
        play(t < 60 ? [base] : phrase, 0.7)
      }
    }
    const f = () => {
      if (document.hidden) pause()
    }
    tick()
    const id = setInterval(tick, 125)
    document.addEventListener('visibilitychange', f)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', f)
    }
  }, [running])
  return (
    <div className="stack">
      <div className="readout">
        {Math.floor(remain / 60)}:{String(remain % 60).padStart(2, '0')}
      </div>
      <h2>
        {!remain
          ? 'Warm-up complete'
          : sec < 60
            ? 'Hum one easy note'
            : sec < 180
              ? 'Follow the short pattern'
              : 'Repeat it on “ah”'}
      </h2>
      <p>
        One minute of humming, two of short patterns, then two on “ah.” Pause between tries. Stop if it
        feels uncomfortable.
      </p>
      <strong>{pattern.map(note).join(' · ')}</strong>
      <B
        main
        icon={running ? 'stop' : 'play'}
        onClick={() => {
          if (running) return pause()
          if (!remain) elapsed.current = 0
          stop()
          began.current = performance.now() - elapsed.current
          run(true)
        }}
      >
        {running
          ? 'Pause the exercise'
          : sec && remain
            ? 'Resume the exercise'
            : 'Start my five-minute warm-up'}
      </B>
      <div className="row">
        <B
          disabled={base <= l}
          onClick={() => {
            pause()
            set(base - 1)
          }}
        >
          Lower a semitone
        </B>
        <B
          disabled={base >= h}
          onClick={() => {
            pause()
            set(base + 1)
          }}
        >
          Raise a semitone
        </B>
      </div>
      <B
        onClick={() => {
          pause()
          play(pattern)
        }}
      >
        {sec ? 'Repeat this pattern' : 'Hear my starting note'}
      </B>
      <B
        link
        onClick={() => {
          pause()
          compact(!small)
        }}
      >
        {small ? 'Use the full pattern' : 'Use a smaller pattern'}
      </B>
      <B
        link
        onClick={() => {
          pause()
          elapsed.current = 0
          time(0)
        }}
      >
        End my warm-up
      </B>
    </div>
  )
}
export function Tools({ page, practice }) {
  const Tool = { 4: Alto, 5: Warm, 6: Song }[page]
  return (
    <section className="surface utility">
      <Tool key={String(practice)} practice={practice} />
    </section>
  )
}
