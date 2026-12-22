import { detectPitch } from '../lib/pitch'
export const steps = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => i + a)
export const note = (n) =>
  n == null ? '—' : 'C C# D D# E F F# G G# A A# B'.split(' ')[n % 12] + (Math.floor(n / 12) - 1)
export const midi = (s) => steps(12, 108).find((n) => note(n) === s?.replace('♯', '#'))
export const cents = (x) => (x === 0 ? 'On pitch' : Math.abs(x) + '¢ ' + (x > 0 ? 'high' : 'low'))
export const mean = (a) => Math.round(a.reduce((v, w) => v + w, 0) / a.length)
export const span = ([l, h]) => {
  let d = h - l
  return d + ' semitones · ' + (d / 12).toFixed(2) + ' octaves'
}
export function suggest([l, h]) {
  const pad = Math.min(Math.floor((h - l) * 0.2), Math.floor((h - l - 4) / 2))
  return pad > 0 ? [l + pad, h - pad] : [l, h]
}
export function pattern([l, h]) {
  return h - l < 4
    ? [Math.round((l + h) / 2)]
    : steps(0, 4).map((i) => l + Math.round((i * (h - l)) / 4))
}
export function change([l, h], [a, b]) {
  const shift = l - a > h - b ? null : Math.max(l - a, Math.min(0, h - b))
  return shift === null
    ? 'The song is ' +
        (b - a - h + l) +
        ' semitones wider than your range. Try another arrangement or change part of the melody.'
    : (shift === 0
        ? 'Keep this key.'
        : (shift < 0 ? 'Lower' : 'Raise') +
          ' the key by ' +
          Math.abs(shift) +
          ' semitone' +
          (Math.abs(shift) === 1 ? '' : 's') +
          '.') +
        ' You’ll sing ' +
        note(a + shift) +
        ' to ' +
        note(b + shift) +
        '. Try the chorus twice.'
}
let ctx,
  stream,
  frame,
  version = 0,
  voices = new Set()
export function stop() {
  version++
  cancelAnimationFrame(frame)
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  for (let o of voices) o.stop()
  voices.clear()
}
export function arm() {
  if (!ctx || ctx.state === 'closed') ctx = new (window.AudioContext || window.webkitAudioContext)()
  if (ctx.state !== 'running') return ctx.resume()
}
export function play(list, space = 0.68) {
  arm()
  for (let [i, n] of list.entries()) {
    let o = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime + i * space
    o.frequency.value = 440 * 2 ** ((n - 69) / 12)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.16, t + 0.018)
    g.gain.exponentialRampToValueAtTime(0.0001, t + space * 0.92)
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + space)
    voices.add(o)
    o.onended = () => voices.delete(o)
  }
}

// A single owner per tab. Ignore late permission grants after stop or tab switch.
export async function listen({ targets = [], hold = 800, each, finish, fail, live = false, show }) {
  stop()
  const ticket = version
  try {
    await arm()
    if (ticket !== version) return
    const input = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
      video: false,
    })
    if (ticket !== version) {
      input.getTracks().forEach((t) => t.stop())
      return
    }
    stream = input
    const analyzer = ctx.createAnalyser()
    analyzer.fftSize = 2048
    ctx.createMediaStreamSource(input).connect(analyzer)
    const data = new Float32Array(2048),
      results = []
    let from = 0,
      until = 0,
      last = 0,
      since = 0,
      batch = [],
      deadline = 0
    const error = (e) => {
      if (ticket === version) {
        stop()
        fail(e, results)
      }
    }
    input.getAudioTracks()[0].onended = () => error('interrupted')
    const next = () => {
      let t = targets[results.length]
      if (t != null) {
        play([t])
        each(results.length, true, null, results.slice())
      }
      from = performance.now() + (t != null ? 950 : results.length ? 680 : 0)
      until = from + 14500
      deadline = from
      batch = []
    }
    next()
    function tick(time) {
      if (ticket !== version) return
      frame = requestAnimationFrame(tick)
      if (time < from || time - last < 48) return
      if (!live && time > until) return error('quiet')
      if (time - last > 200) batch = []
      last = time
      if (deadline) {
        each(results.length, false)
        deadline = 0
      }
      analyzer.getFloatTimeDomainData(data)
      const { hz, clarity } = detectPitch(data, ctx.sampleRate)
      const m = hz && clarity >= 0.78 ? 69 + 12 * Math.log2(hz / 440) : null
      if (live) {
        show(m, hz, 0)
        return
      }
      const target = targets[results.length]
      if (!m || (!targets.length && results.length && m < results[0] + 0.65)) {
        batch = []
        show(m, hz, 0)
        return
      }
      if (!batch.length || Math.abs(m - batch[0]) > 0.7) {
        batch = []
        since = time
      }
      batch.push(m)
      show(m, hz, Math.min(1, (time - since) / hold))
      if (time - since < hold || batch.length < 6) return
      const median = batch.slice().sort((a, b) => a - b)[Math.floor(batch.length / 2)]
      const value = target == null ? Math.round(median) : Math.round((median - target) * 100)
      if (target != null && Math.abs(value) > 2400) return error('octave')
      results.push(value)
      if (results.length === (targets.length || 2)) {
        stop()
        finish(results)
        return
      }
      if (!targets.length) each(1, false, results[0])
      next()
    }
    frame = requestAnimationFrame(tick)
  } catch (e) {
    if (ticket === version) {
      stop()
      fail(['NotAllowedError', 'SecurityError'].includes(e.name) ? 'denied' : 'unavailable', [])
    }
  }
}
