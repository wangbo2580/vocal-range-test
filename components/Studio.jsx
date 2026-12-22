'use client'
import { useState, useEffect, useRef } from 'react'
import { note, span, play, stop, listen, suggest, pattern, cents } from './listen'
import { B, Icon, Pair, Keys, paths, labels, card, api, Pick } from './UI'
import { Tools, Monitor } from './Tools'
import { Account } from './Account'
import {loadResults,storeResults,StorageChoice} from './RangeStorage'
import art from './art.json'
import { track } from '../lib/shipsite-events'

function event(name, detail = {}) {
  if (process.env.NEXT_PUBLIC_BUILD_ENV === 'production')
    track(name, { ...detail, variant: detail.method || detail.error })
}
const errors = {
  denied: 'Microphone access blocked',
  unavailable: 'No microphone available',
  quiet: 'No steady note yet',
  interrupted: 'Listening paused',
  octave: 'Try the same octave',
  clip: 'Try a clearer solo recording',
  size: 'Choose a file under 20 MB',
}
const introductions = [
  'Sing your lowest and highest steady notes. Play them back and see how many octaves you cover.',
  'Know your two notes? Enter them to see how many octaves and semitones you sing.',
  'Hear a note. Sing it back. See how close you got.',
  'Hum a steady note to see its name and frequency.',
  'Can you sing the whole line comfortably? Try each part twice.',
  'Choose a note you can hum easily. Hear the first exercise before you join in.',
  'Check whether a different key puts both ends of the song inside your practice range.',
  'Test your range and retry notes for free. Choose a plan for guided practice and progress tracking.',
  'Continue your guided exercises and review your progress.',
]
export default function Studio({ route }) {
  const page = paths.indexOf(route),
    initial = ['home', 'manual', 'rate', 'tool', 'tool', 'tool', 'tool', 'tool', 'tool'][page]
  const [s, state] = useState(initial),
    [sound, mute] = useState(true),
    [record, save] = useState(null),
    [range, set] = useState([45, 64]),
    [pr, adjust] = useState([48, 60]),
    [history, list] = useState([])
  const [now, key] = useState(null),
    [progress, meter] = useState(0),
    [msg, tell] = useState(''),
    [task, take] = useState(null),
    [index, at] = useState(0),
    [demo, hear] = useState(false),
    [scores, score] = useState([]),
    [again, retry] = useState([]),
    [low, bottom] = useState(null),
    [saved, sync] = useState(''),
    [more, detail] = useState(false)
  const file = useRef(null),
    seq = useRef(0),
    action = useRef(null),
    flash = useRef(),
    dialog = useRef(null)
  const idle = s === 'home',
    busy = ['low', 'high', 'take', 'file'].includes(s),
    err = errors[s],
    measured = record?.range,
    group = pattern(pr)
  const cleanup = () => {
    seq.current++
    stop()
    clearTimeout(flash.current)
  }
  function go(v) {
    state(v)
    key(null)
    meter(0)
    tell('')
    bottom(null)
    clearTimeout(flash.current)
  }
  function exit(v = initial) {
    cleanup()
    go(v)
    take(null)
    action.current = null
  }
  function restore(r) {
    save(r)
    set(r.range)
    adjust(r.practice || suggest(r.range))
    sync('')
  }
  useEffect(() => {
    let h = loadResults()
    list(h)
    if (h[0]) restore(h[0])
    if (location.search.includes('auth=failed'))
      tell('Sign-in did not finish. Continue for free or retry in My practice.')
    if (location.search.includes('paid=') && page !== 8) {
      location.replace('/practice/' + location.search)
      return
    }
    if (location.hash === '#result' && h[0]) go('result')
    const hide = () => {
      if (document.hidden || document.visibilityState === 'hidden') {
        cleanup()
        action.current?.()
      }
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', hide)
    return () => {
      cleanup()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', hide)
    }
  }, [])
  useEffect(() => {
    if (s !== initial) {
      const el = document.querySelector('h1')
      el?.focus({ preventScroll: true })
      if (scrollY > 70) window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [s])
  function hit(n) {
    if (!busy) {
      stop()
      if (sound) play([n])
      key(n)
      clearTimeout(flash.current)
      flash.current = setTimeout(() => key(null), 650)
    }
  }
  function complete(r, source) {
    cleanup()
    action.current = null
    let row = { range: r, source, id: crypto.randomUUID(), date: new Date().toLocaleDateString() },
      rows = [row, ...history].slice(0, 20)
    restore(row)
    list(rows)
    go('result')
    take(null)
    detail(false)
    if (!storeResults(rows)) tell('Storage blocked. Download a copy before closing this page.')
    event('task_complete', { method: source })
  }
  function show(m, hz, p) {
    key(m ? Math.round(m) : null)
    meter(p)
  }
  function fail(e) {
    action.current = null
    go(e)
    event('task_error', { error: e })
  }
  function start() {
    cleanup()
    take(null)
    go('low')
    event('task_start', { method: 'mic' })
    action.current = () => fail('interrupted')
    listen({
      hold: 720,
      show,
      each: (i, d, l) => {
        if (i && l) {
          go('high')
          bottom(l)
        }
      },
      finish: (r) => complete(r, 'mic'),
      fail,
    })
  }
  async function read(f) {
    if (!f) return
    cleanup()
    take(null)
    go('file')
    const id = seq.current
    if (f.size > 20 * 1024 * 1024) return fail('size')
    action.current = () => fail('interrupted')
    event('task_start', { method: 'recording' })
    try {
      const { analyseRecording } = await import('../lib/pitch')
      const { lowestMidi: a, highestMidi: b } = await analyseRecording(f, {
        maxSeconds: 120,
        onProgress: (p) => {
          if (id !== seq.current) throw Error()
          meter(p)
        },
      })
      if (id === seq.current) {
        if (a == null || b == null || a >= b) fail('clip')
        else complete([a, b], 'recording')
      }
    } catch {
      if (id === seq.current) fail('clip')
    }
  }
  function sing(job, prior = []) {
    cleanup()
    go('take')
    take(job)
    at(prior.length)
    hear(true)
    if (!prior.length) event('task_start', { method: 'pitch' })
    let done = prior
    action.current = () => {
      take({ ...job, prior: done })
      fail('interrupted')
    }
    listen({
      targets: job.notes.slice(prior.length),
      hold: job.hold,
      show,
      each: (i, d, l, partial) => {
        at(prior.length + i)
        hear(d)
        if (d) {
          meter(0)
          key(null)
        }
        if (partial) done = prior.concat(partial)
      },
      fail: (e, partial) => {
        take({ ...job, prior: prior.concat(partial) })
        fail(e)
      },
      finish: (values) => {
        action.current = null
        const res = prior.concat(values).map((delta, i) => ({ n: job.notes[i], delta }))
        event('task_complete', { method: 'pitch' })
        if (job.guided) {
          exit('tool')
          job.guided(res.map((x) => x.delta))
          return
        }
        if (job.second) {
          retry(res)
          go('second')
        } else {
          score(res)
          retry([])
          go('first')
        }
      },
    })
  }
  function manual() {
    cleanup()
    take(null)
    go('manual')
    event('task_start', { method: 'manual' })
  }
  const options = (
    <div className="other">
      <B icon="up" onClick={() => file.current.click()}>
        Choose a recording
      </B>
      <B icon="piano" onClick={manual}>
        Enter my notes instead
      </B>
    </div>
  )
  let title = labels[page],
    desc = introductions[page],
    status = 'Ready to sing',
    panel,
    center,
    sub = sound ? 'Tap a key to hear it' : 'Turn sound on to hear the keys',
    band
  const back = task?.guided ? 'tool' : record ? 'result' : initial
  const begin = () => sing({ notes: group })
  const beginButton = (
    <B main icon="play" onClick={begin}>
      {group.length === 1
        ? 'Practice one note'
        : s === 'rate'
          ? 'Try five notes for free'
          : 'Check my pitch on five notes'}
    </B>
  )
  if (idle) {
    title = (
      <>
        How <span>high</span> and <span>low</span> can you sing?
      </>
    )
    center = (
      <B main icon="mic" onClick={start}>
        Start my free test
      </B>
    )
    panel = (
      <div className="nomicro">
        <span>No microphone?</span>
        {options}
      </div>
    )
  } else if (busy) {
    const running = s === 'take',
      up = s === 'high',
      target = task?.notes[index]
    title = running
      ? demo
        ? 'Listen to ' + note(target) + '.'
        : 'Sing ' + note(target) + ' back on “ah.”'
      : up
        ? 'Start in the middle.'
        : s === 'file'
          ? 'Checking your recording'
          : 'Sing down slowly.'
    desc = running
      ? demo
        ? 'Wait for the tone to finish.'
        : 'Hold that note steady for ' + (task.hold || 800) / 1000 + ' seconds.'
      : up
        ? 'Sing higher without pushing. Hold your highest comfortable note.'
        : s === 'file'
          ? 'The test checks the first two minutes.'
          : 'Hold your lowest comfortable note.'
    status = running
      ? 'Note ' + (index + 1) + ' of ' + task.notes.length
      : up
        ? '2 of 2 · High note'
        : s === 'file'
          ? 'On this device'
          : '1 of 2 · Low note'
    sub = running
      ? demo
        ? 'Listen first'
        : 'Sing now'
      : up
        ? 'Low note saved · ' + note(low)
        : s === 'file'
          ? Math.round(progress * 100) + '%'
          : 'Hold that note steady for a moment.'
    center = (
      <div className="disc">
        {running && demo ? note(target) : now ? note(now) : <Icon name={s === 'file' ? 'up' : 'mic'} />}
      </div>
    )
    panel = (
      <div className="stack">
        <progress value={progress} max="1" aria-label="Progress" />
        <B icon="stop" onClick={() => exit(running ? back : initial)}>
          {running ? 'Stop this take' : s === 'file' ? 'Cancel' : 'Stop listening'}
        </B>
      </div>
    )
  } else if (err) {
    title = err
    desc =
      s === 'denied'
        ? 'Allow microphone access in settings or enter your notes.'
        : s === 'size' || s === 'clip'
          ? 'Use a short solo clip with two different steady notes.'
          : s === 'interrupted'
            ? 'Restart when you’re ready. Completed notes in this take are still here.'
            : 'Move closer and hum one steady note. Try a quieter room.'
    status = 'Microphone off'
    panel = (
      <div className="stack">
        {task ? (
          <>
            <B main icon="mic" onClick={() => sing(task, task.prior)}>
              Resume my check
            </B>
            <B onClick={() => exit(back)}>Stop this take</B>
          </>
        ) : (
          <>
            <B main icon="mic" onClick={start}>
              {s === 'quiet' ? 'Try one note again' : 'Try my microphone again'}
            </B>
            {options}
          </>
        )}
      </div>
    )
  } else if (s === 'manual' || s === 'adjust') {
    let adj = s === 'adjust',
      [l, h] = range,
      valid = h > l && (!adj || h - l >= 4)
    if (adj || page !== 1) {
      title = adj ? 'Which notes feel easy to repeat?' : 'Enter your notes'
      desc = adj ? 'Choose limits inside your measured range.' : 'Choose your lowest and highest notes.'
    }
    status = adj ? 'Practice range' : 'Manual entry'
    band = range
    center = (
      <div className="reading">
        <strong>
          {note(l)} – {note(h)}
        </strong>
      </div>
    )
    panel = (
      <div className="stack">
        <Pair range={range} set={set} min={adj ? measured[0] : 24} max={adj ? measured[1] : 84} />
        <p role="status">
          {valid
            ? span(range)
            : l > h
              ? 'Swap your notes to put the lower note first.'
              : adj
                ? 'Allow at least four semitones.'
                : 'Choose a different second note.'}
        </p>
        {l > h ? (
          <B main onClick={() => set([h, l])}>
            Swap my notes
          </B>
        ) : (
          <B
            main
            icon="note"
            disabled={!valid}
            onClick={() => {
              if (!adj) return complete(range, 'manual')
              adjust(range)
              const r = { ...record, practice: range },
                rows = [r, ...history.filter((x) => x.id !== r.id)].slice(0, 20)
              save(r)
              list(rows)
              storeResults(rows)
              go('result')
            }}
          >
            {adj ? 'Use this range' : page === 1 ? 'Calculate my vocal range' : 'See my results'}
          </B>
        )}
        <B
          link
          onClick={() => {
            if (measured) set(measured)
            if (page === 1 && !record) start()
            else exit(record ? 'result' : initial)
          }}
        >
          {record
            ? 'Back to my range'
            : page === 1
              ? 'Find my notes with the microphone'
              : 'Back to test'}
        </B>
      </div>
    )
  } else if (s === 'result') {
    title = 'Your vocal range'
    desc = {
      manual: 'This span comes from the notes you entered.',
      mic: 'These are the steady notes the microphone picked up.',
      recording: 'This clip may use only part of your range.',
    }[record.source]
    status = 'Your results'
    band = measured
    const types = [
      ['Bass', 40, 64],
      ['Baritone', 45, 69],
      ['Tenor', 48, 72],
      ['Alto', 53, 77],
      ['Mezzo-soprano', 57, 81],
      ['Soprano', 60, 84],
    ]
      .filter(([, a, b]) => Math.min(b, measured[1]) - Math.max(a, measured[0]) >= 12)
      .map((x) => x[0])
    center = (
      <div className="reading">
        <strong>{measured.map(note).join(' – ')}</strong>
        <span>{span(measured)}</span>
      </div>
    )
    panel = (
      <div className="stack">
        <p>
          {group.length === 1 ? (
            'This pattern needs more room. Try matching one note.'
          ) : (
            <>
              Practice from <strong>{pr.map(note).join(' to ')}</strong> ·{' '}
              {record.practice ? 'Your selection' : 'Suggested range'}
            </>
          )}
        </p>
        {beginButton}
        <p className="minihelp">Free · Hear each note before you sing it.</p>
        <div className="row">
          <B
            icon="sound"
            onClick={() => {
              stop()
              play(measured)
            }}
          >
            Hear both notes
          </B>
          <B
            icon="piano"
            onClick={() => {
              set(measured)
              manual()
            }}
          >
            Edit my notes
          </B>
        </div>
        <div className="minor">
          {group.length > 1 && (
            <B
              link
              onClick={() => {
                set(pr)
                go('adjust')
              }}
            >
              Adjust my practice range
            </B>
          )}
          <a href={paths[6]}>Check a song’s key</a>
          <B link data-shipsite-export="svg" onClick={() => card(measured)}>
            Download my range card
          </B>
          <B link onClick={start}>
            Retake the test
          </B>
        </div>
        <p>
          {types.length
            ? 'Your notes overlap ' + types.join(', ') + '. Try a phrase in each part before choosing.'
            : 'These notes don’t point to a clear voice type.'}
        </p>
        <B link onClick={() => detail(!more)}>
          View my results &amp; save options
        </B>
        {more && (
          <div className="stack">
            <p>Save the notes, span and test method to your account? Your audio stays here.</p>
            <B
              disabled={saved === 'Saved'}
              onClick={async () => {
                try {
                  await api('results', {
                    lowest_note: note(measured[0]),
                    highest_note: note(measured[1]),
                    source: record.source,
                    client_id: record.id,
                  })
                  sync('Saved')
                } catch (e) {
                  sync(e.status === 401 ? 'Sign in' : 'Retry saving my result')
                }
              }}
            >
              Save my result
            </B>
            {saved === 'Sign in' ? (
              <a href="/api/auth/google/start?return=/practice/">Sign in to save</a>
            ) : (
              <p role="status">{saved}</p>
            )}
            <h3>My results</h3><StorageChoice rows={history} onClear={()=>{list([]);save(null);set([45,64]);adjust([48,60]);exit()}}/>
            {history.map((x) => (
              <B
                key={x.id}
                onClick={() => {
                  restore(x)
                  detail(false)
                }}
              >
                {x.range.map(note).join(' – ')} · {x.date}
              </B>
            ))}

          </div>
        )}
      </div>
    )
  } else if (s === 'rate') {
    status = 'Free pitch check'
    band = pr
    panel = (
      <div className="stack">
        <Pair range={pr} set={adjust} />
        {pr[0] >= pr[1] ? (
          <p>Choose two notes in ascending order.</p>
        ) : (
          <>
            {beginButton}
            <B
              onClick={() => {
                stop()
                play(group)
              }}
            >
              Hear an example first
            </B>
          </>
        )}
        <p>This check measures pitch. Your tone, style and expression are yours.</p>
      </div>
    )
  } else if (s === 'first' || s === 'second') {
    const last = s === 'second',
      hard = scores
        .slice()
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .slice(0, 2)
    title = last ? 'Compare your takes' : 'How close did you get?'
    desc = last
      ? 'First take and second take · Same two targets'
      : scores.length +
        ' of ' +
        scores.length +
        ' notes measured · ' +
        scores.filter((x) => Math.abs(x.delta) <= 25).length +
        ' within ±25 cents'
    status = last ? 'Second take' : 'First take'
    panel = (
      <div className="stack">
        <div className="readings">
          {(last ? hard : scores).map(({ n, delta }, i) => {
            const diff = last ? Math.abs(delta) - Math.abs(again[i].delta) : 0
            return (
              <button
                key={n}
                className={hard.some((x) => x.n === n) ? 'miss' : ''}
                onClick={() => {
                  stop()
                  play([n, n + delta / 100])
                }}
              >
                <strong>{note(n)}</strong>
                <span>{cents(delta)}</span>
                {Math.abs(delta) > 1050 && <span>Heard {note(n + Math.round(delta / 100))}</span>}
                {last && (
                  <>
                    <b>↓</b>
                    <span>{cents(again[i].delta)}</span>
                    <span>
                      {!diff
                        ? 'Same distance'
                        : Math.abs(diff) + '¢ ' + (diff > 0 ? 'closer' : 'farther')}
                    </span>
                  </>
                )}
              </button>
            )
          })}
        </div>
        <p>100 cents make one semitone. Tap a result to hear the target and your pitch.</p>
        {last ? (
          <a className="primary" href={paths[7]}>
            See practice plans
          </a>
        ) : scores.length > 1 ? (
          <B main icon="mic" onClick={() => sing({ notes: hard.map((x) => x.n), second: true })}>
            Retry my two hardest notes
          </B>
        ) : null}
        <div className="row">
          <B main={scores.length === 1} onClick={begin}>
            {scores.length === 1 ? 'Try that note again' : 'Repeat this set'}
          </B>
          <B onClick={() => exit(back)}>{record ? 'Back to my range' : 'Choose new notes'}</B>
        </div>
      </div>
    )
  }

  function lowerClick(e) {
    const el = e.target.closest('button')
    if (!el) return
    let k = el.dataset.act
    if (k === 'start') start()
    else if (k === 'manual') manual()
    else if (el.dataset.key) hit(+el.dataset.key)
    else if (k) location.assign(paths[{ song: 6, alto: 4, check: 2 }[k] || 0])
  }
  const related = [
    [1, 3],
    [2, 4],
    [5, 7],
    [0, 2],
    [6, 1],
    [3, 7],
    [4, 0],
    [2, 0],
    [7, 0],
  ][page]
  const end = (n, label) =>
    n != null && (
      <button className="ends" disabled={busy} onClick={() => hit(n)}>
        <span className="mini">{label} note</span>
        <b>{note(n)}</b>
      </button>
    )
  return (
    <>
      <header>
        <div className="bar flex items-center justify-between">
          <a className="brand flex items-center" href="/">
            <span dangerouslySetInnerHTML={{ __html: art.logo }} />
            Vocal Range Test
          </a>
          <nav className="flex items-center">
            <button className="pair flex items-center" onClick={() => dialog.current.showModal()}>
              Tools <Icon name="down" />
            </button>
            <a href={idle ? '#how' : '/methodology/'}>How it works</a>
            <a href={paths[7]}>Pricing</a>
            <a href={paths[8]} className="account">
              My practice
            </a>
          </nav>
          <div className="mobile">
            <button className="pair flex items-center" onClick={() => dialog.current.showModal()}>
              Menu <Icon name="menu" />
            </button>
          </div>
        </div>
      </header>
      <dialog ref={dialog} aria-label="All tools">
        <div className="stack">
          <B icon="close" onClick={() => dialog.current.close()}>
            Close
          </B>
          {paths.map((p, i) => (
            <a key={p} href={p}>
              {labels[i]}
            </a>
          ))}
          <a href="/methodology/">How it works</a>
        </div>
      </dialog>
      <input
        hidden
        type="file"
        accept="audio/*,.m4a,.wav,.mp3"
        ref={file}
        onChange={(e) => {
          read(e.target.files[0])
          e.target.value = ''
        }}
      />
      <main className={'shell ' + (busy ? 'listening' : '')} data-state={s}>
        <div className="intro" aria-live="polite">
          <h1 tabIndex="-1">{title}</h1>
          <p>{desc}</p>
        </div>
        {page >= 7 && <Account page={page} record={record} sing={sing} active={s === 'tool'} />}
        {s === 'tool' ? (
          page === 3 ? (
            <Monitor />
          ) : page < 7 ? (
            <Tools page={page} practice={record ? pr : null} />
          ) : null
        ) : (
          <section className="surface" aria-label="Vocal range test">
            <div className="mast flex items-center justify-between">
              <i className="screw" />
              <span className="mini">
                <i className="led" />
                {status}
              </span>
              <div className="gridline" />
              {!busy && (
                <button
                  onClick={() => {
                    stop()
                    mute(!sound)
                  }}
                >
                  <Icon name={sound ? 'sound' : 'mute'} />
                  {sound ? 'Sound on' : 'Sound off'}
                </button>
              )}
              <i className="screw" />
            </div>
            <div className="screen">
              <div className="scope">
                <img
                  aria-hidden="true"
                  className="wave"
                  src={idle ? '/wave-home.svg' : '/wave-active.svg'}
                  alt=""
                />
                {end(band?.[0] ?? low, 'Low')}
                <div className="focus">
                  {center || (
                    <div className="disc">{now ? note(now) : <Icon name={err ? 'mute' : 'note'} />}</div>
                  )}
                </div>
                {end(band?.[1], 'High')}
                {idle && (
                  <span className="permission">No sign-up. Allow microphone access when prompted.</span>
                )}
              </div>
              <Keys range={band} now={now} busy={busy} hit={hit} />
            </div>
            <p className="hint">{sub}</p>
            <div className="flow">{panel}</div>
            {msg && <p role="status">{msg}</p>}
          </section>
        )}
        {page < 7 && (
          <div className="privacy">
            <Icon name="lock" />
            Your browser analyzes the sound on your device.
          </div>
        )}
      </main>
      {!busy && (
        <div className="subnav" onClick={lowerClick}>
          {idle && <div dangerouslySetInnerHTML={{ __html: art.lower + '</div>' }} />}
          <div className="minor links">
            {related.map((i) => (
              <a key={i} href={paths[i]}>
                {labels[i]}
              </a>
            ))}
            {page === 8 && <a href="/contact/">Get help</a>}
          </div>
          <div dangerouslySetInnerHTML={{ __html: art.foot }} />
        </div>
      )}
    </>
  )
}
