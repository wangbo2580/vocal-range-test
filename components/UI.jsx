import { useEffect, useState } from 'react'
import { note, steps, play, span } from './listen'
import art from './art.json'
export const paths = [
  '/',
  '/vocal-range-calculator/',
  '/rate-my-singing/',
  '/vocal-pitch-monitor/',
  '/alto-vocal-range/',
  '/vocal-warm-ups/',
  '/song-key-for-my-voice/',
  '/pricing/',
  '/practice/',
]
export const labels = [
  'Vocal Range Test',
  'Vocal Range Calculator',
  'Rate My Singing',
  'Vocal Pitch Monitor',
  'Alto Vocal Range',
  'Vocal Warm-Ups',
  'What key should I sing in?',
  'Practice plans',
  'My practice',
]
export function Icon({ name }) {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={art.icons[name]} />
    </svg>
  )
}
export function B({ icon, main, link, children, ...props }) {
  return (
    <button type="button" className={main ? 'primary' : link ? 'link' : 'outline'} {...props}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  )
}
export function Pick({ label, v, set, min = 24, max = 84 }) {
  return (
    <label>
      {label}
      <select value={v} onChange={(e) => set(+e.target.value)}>
        {steps(min, max).map((n) => (
          <option value={n} key={n}>
            {note(n).replace('#', '♯')}
            {note(n).includes('#') ? ' / ' + note(n + 1)[0] + '♭' + note(n).slice(-1) : ''}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Pair({ range: [a, b], set, min, max }) {
  return (
    <div className="sel">
      <Pick label="Lowest note" v={a} set={(v) => set([v, b])} min={min} max={max} />
      <Pick label="Highest note" v={b} set={(v) => set([a, v])} min={min} max={max} />
    </div>
  )
}
export function Keys({ range, now, busy, hit }) {
  const [small, size] = useState(false)
  useEffect(() => {
    const f = () => size(innerWidth < 650)
    f()
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  let [l, h] = range || [],
    keys = steps(
      Math.min(36, 12 * Math.floor((l ?? now ?? 36) / 12)),
      Math.max(small ? 72 : 84, 12 * Math.ceil((h ?? now ?? 72) / 12)),
    )
  let count = keys.filter((n) => !note(n).includes('#')).length,
    w = 0
  return (
    <div className="keys" aria-label="Piano">
      {keys.map((n) => {
        const black = note(n).includes('#'),
          style = black
            ? { left: (100 * w) / count + '%', width: 64 / count + '%', translate: '-50% 0' }
            : undefined
        if (!black) w++
        return (
          <button
            disabled={busy}
            key={n}
            aria-label={'Play ' + note(n)}
            style={style}
            className={
              (black ? 'black ' : '') +
              ([l, h, now].includes(n) ? 'mark' : n > l && n < h ? 'between' : '')
            }
            onClick={() => hit(n)}
          >
            {n % 12 === 0 ? note(n) : ''}
          </button>
        )
      })}
    </div>
  )
}
export function saveFile(name, content, type = 'text/plain') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function card(range) {
  const [a, b] = range.map(note)
  saveFile(
    'my-vocal-range.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="100%" height="100%" fill="#19140d"/><g text-anchor="middle" x="480" fill="#fff3de" font-family="Georgia,serif"><text x="480" y="105" font-size="38">My vocal range</text><text x="480" y="266" font-size="116" fill="#e3a93f">${a} – ${b}</text><text x="480" y="354" font-size="36">${span(range)}</text><text x="480" y="466" font-size="26">vocalrangetest.tools</text></g></svg>`,
    'image/svg+xml',
  )
}
export async function api(path, data, method = data ? 'POST' : 'GET') {
  const r = await fetch('/api/' + path, {
    method,
    body: data ? JSON.stringify(data) : undefined,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  })
  const v = await r.json()
  if (!r.ok) throw Object.assign(Error(v.error || 'Request failed'), { status: r.status })
  return v
}
export const get = (k, f) => {
  try {
    return JSON.parse(localStorage.getItem('vrt.' + k)) ?? f
  } catch {
    return f
  }
}
export const put = (k, v) => {
  try {
    localStorage.setItem('vrt.' + k, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
