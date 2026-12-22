import SupportInbox from './SupportInbox'
import { useState, useEffect } from 'react'
import { api, B, Pair, saveFile } from './UI'
import { play, stop, note, midi, suggest, cents } from './listen'

const offers = [
  [
    'practice',
    'Monthly practice',
    '$6.99 / month',
    '90 guided sessions per month. Renews monthly until canceled.',
  ],
  [
    'practice-annual',
    'Yearly practice',
    '$69 / year',
    '90 guided sessions per month. Billed yearly and renews annually until canceled.',
  ],
  [
    'range-program',
    '30-Day Range Program',
    '$19 once',
    '60 guided sessions across 30 days. Repeat your starting test on day 30. No renewal.',
  ],
]
const name = (t) => offers.find((o) => o[0] === t)?.[1] || 'Free'
const fmt = (t) => (t ? new Date(t).toLocaleDateString('en-US', { dateStyle: 'medium' }) : '—')
const signed = '/api/auth/google/start?return=/practice/'
const open =
  process.env.NEXT_PUBLIC_BUILD_ENV === 'production' &&
  process.env.NEXT_PUBLIC_VRT_CHECKOUT === 'enabled'
const reason = {
  quota_exhausted: 'No guided sessions left in this period. Free tools stay available.',
  confirm_original_targets: 'Reconfirm the original notes before the final comparison.',
  course_complete: 'Your final comparison is ready.',
  choose_range: 'Choose the notes you can comfortably repeat.',
  measure_range: 'Start by saving a range for practice.',
}
function Report({ row }) {
  return row ? (
    <p>
      {row.phase} · {row.results.map((t) => t.target + ' ' + cents(t.cents)).join(' · ')}
    </p>
  ) : null
}
export function Account({ active, page, record, sing }) {
  const [u, setUsage] = useState(null),
    [plan, show] = useState(null),
    [hist, history] = useState(null),
    [range, set] = useState(null),
    [message, tell] = useState(''),
    [pending, keep] = useState(null),
    [working, busy] = useState(false),
    [selected, choose] = useState(null),
    [billingNotice, notifyBilling] = useState(''),
    [returned, returnedFrom] = useState(false),
    [remove, ask] = useState(false),
    [failure, error] = useState(false)
  async function refresh(id) {
    error(false)
    try {
      let usage = await api('usage')
      setUsage(usage)
      let order = usage.plans.find((p) => p.order_id === id)?.order_id || usage.order_id
      let p = order ? await api('plan?order_id=' + order) : null
      show(p)
      choose(order)
      if (p?.latest) set(suggest([midi(p.latest.lowest_note), midi(p.latest.highest_note)]))
      let old = order || usage.latest_order_id
      history(old ? await api('practice/history?order_id=' + old).catch(() => null) : null)
    } catch (e) {
      if (e.status === 401) {
        setUsage({ state: 'guest' })
        show(null)
        history(null)
      } else error(true)
    }
  }
  useEffect(() => {
    const query = new URLSearchParams(location.search)
    returnedFrom(query.has('paid'))
    if(query.has('portal')) notifyBilling('We could not open billing. If you need to cancel, contact us now with your purchase email.')
    else if(query.get('checkout')==='already_active') notifyBilling('You already have access. Open My practice to continue.')
    else if(query.has('checkout')) notifyBilling('Checkout could not open. Check My practice for any pending payment before trying again.')
    refresh()
  }, [])
  async function run(f) {
    busy(true)
    tell('')
    try {
      await f()
    } catch (e) {
      tell('Unable to save. Check your connection and try again.')
    } finally {
      busy(false)
    }
  }
  const item = plan?.plan.items[0],
    latest = plan?.latest,
    cal = plan?.calibrated_to,
    guest = u?.state === 'guest',
    waiting = u?.checkout_pending || u?.state === 'pending' || (returned && !u?.order_id),
    owned = !!u?.order_id
  async function save() {
    const [l, h] = record.range.map(note)
    const r = await api('results', {
      client_id: record.id,
      source: record.source,
      lowest_note: l,
      highest_note: h,
    })
    const [a, b] = (record.practice || suggest(record.range)).map(note)
    await select(r.result_id, a, b)
  }
  async function select(id, a, b) {
    await api('plan/range', { result_id: id, lowest_note: a, highest_note: b })
    await refresh(selected)
    tell('Your practice range is saved.')
  }
  async function submit(body, recover = false) {
    keep(body)
    busy(true)
    tell('Saving your take…')
    try {
      let saved = recover
        ? await api('practice/session?attempt_id=' + body.attempt_id).catch((e) => {
            if (e.status !== 404) throw e
          })
        : null
      if (!saved) await api('practice/session', body)
      keep(null)
      tell('Take saved. Your practice history is up to date.')
      await refresh(body.order_id)
    } catch (e) {
      if ([409, 429].includes(e.status)) {
        keep(null)
        tell('Your plan changed. Review the latest exercise and allowance.')
        await refresh(body.order_id)
      } else
        tell('Save unconfirmed. Keep this tab open. Retry to check this same take before resending.')
    } finally {
      busy(false)
    }
  }
  function exercise() {
    const order_id = plan.order_id,
      attempt_id = crypto.randomUUID()
    sing({
      notes: item.targets.map(midi),
      hold: item.hold_ms,
      guided: (values) => submit({ order_id, attempt_id, plan_item_id: item.id, cents: values }),
    })
  }
  const status = failure ? (
    <>
      <p>Account unavailable. Free tools still work.</p>
      <B onClick={() => refresh(selected)}>Check again</B>
    </>
  ) : !u ? (
    <p>Checking your access…</p>
  ) : waiting ? (
    <>
      <p>
        Your payment hasn’t been confirmed here. Check your account before starting another checkout.
      </p>
      <B onClick={() => refresh(selected)}>Check payment status</B>
    </>
  ) : null
  if (page === 7)
    return (
      <>
        {billingNotice && <p role="alert" className="notice">{billingNotice} <a href="/practice/"><u>My practice</u></a> · <a href="/contact/"><u>Contact support</u></a></p>}
        <section className="surface utility">
          <div className="stack">
            <h2>Free · $0</h2>
            <p>Find your range, check a song and retry five notes without an account.</p>
            <a className="primary" href="/rate-my-singing/">
              Try five notes for free
            </a>
            {status}
          </div>
        </section>
        <section className="notice" aria-label="Billing terms">
          {!open&&<p>New purchases are unavailable here. Existing customers can <a href="/practice/"><u>open My practice</u></a>.</p>}
          <p>USD prices. Check the total and any taxes at Waffo Pancake checkout. Paid plans are for adults 18+.</p>
          <p>Full refunds within 14 days of each charge, including renewals. <a href="/refund-policy/"><u>Refund policy</u></a> · <a href="/terms/"><u>Terms</u></a></p>
        </section>
        <div className="offers">
          {offers.map(([id, title, price, copy]) => (
            <article className="surface" key={id}>
              <h2>{title}</h2>
              <strong>{price}</strong>
              <p>{copy}</p>
              {owned || waiting ? (
                <a className="outline" href="/practice/">
                  Review my plan
                </a>
              ) : !open ? (
                <p>Checkout unavailable</p>
              ) : guest ? (
                <a className="outline" href="/api/auth/google/start?return=/pricing/">
                  Sign in to choose this plan
                </a>
              ) : (
                <B
                  disabled={!u || failure}
                  onClick={() => location.assign('/api/pay/checkout?plan=' + id)}
                >
                  Choose {title}
                </B>
              )}
            </article>
          ))}
        </div>
        <section className="surface utility">
          <div className="stack">
            <h2>Which plan fits?</h2>
            <p>
              Practice gives you a continuing routine inside your chosen range. The 30-day program takes
              you from a baseline through steady notes, intervals and short phrases to a final
              comparison. Improvement varies.
            </p>
            <p>
              A completed guided exercise counts as one session. Listening or stopping early uses none.
              Cancel in My practice → Manage subscription to stop renewal. Access continues through the paid period unless refunded. Waffo Pancake is the merchant of record.
              Check the total before paying.
            </p>
            <div className="minor">
              <a href="/refund-policy/">Refund policy</a>
              <a href="/refund/">Request a refund</a>
              <a href="/contact/">Billing help</a>
            </div>
          </div>
        </section>
      </>
    )
  return (
    <section hidden={!active} className="surface utility">
      <div className="stack">
        {status}
        {guest ? (
          <>
            <p>
              Sign in with the account you used at checkout. You can keep testing for free without
              signing in.
            </p>
            <a className="primary" href={signed}>
              Sign in with Google
            </a>
          </>
        ) : (
          u && (
            <>
              <h2>
                {u.state === 'free' ? 'Free account' : u.order_id
                  ? name(u.plans.find((x) => x.order_id === selected)?.plan) + ' · ' + u.state.replaceAll('_', ' ')
                  : ({ pending: 'Payment pending', refunded: 'Payment refunded', expired: 'Plan expired', checkout_incomplete: 'Checkout incomplete' }[u.state] || 'My practice')}
              </h2>
              {active && <SupportInbox/>}

              {u.plans.length > 1 && (
                <label>
                  Plan{' '}
                  <select
                    disabled={working || !!pending}
                    value={selected}
                    onChange={(e) => refresh(+e.target.value)}
                  >
                    {u.plans.map((x) => (
                      <option key={x.order_id} value={x.order_id}>
                        {name(x.plan)} · {x.order_id}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {plan && (
                <>
                  <strong>
                    Day {plan.plan.day_index + 1} · {plan.remaining} of {plan.limit} sessions left
                  </strong>
                  <p>
                    {plan.reset_at
                      ? 'Next reset ' + fmt(plan.reset_at)
                      : 'Access through ' + fmt(plan.ends_at)}
                  </p>
                  {reason[plan.reason] && <p>{reason[plan.reason]}</p>}
                  {item && (
                    <>
                      <h2>{item.title}</h2>
                      <p>{item.description}</p>
                      <strong>{item.targets.join(' · ')}</strong>
                      <B main disabled={working || !!pending || failure} icon="mic" onClick={exercise}>
                        Start today’s exercise
                      </B>
                      <B
                        onClick={() => {
                          stop()
                          play(item.targets.map(midi))
                        }}
                      >
                        Hear the pattern
                      </B>
                      <p>
                        Only completed takes count. We save pitch differences to your account, never the
                        audio.
                      </p>
                      {plan.previous && (
                        <>
                          <h3>Last take</h3>
                          <Report row={plan.previous} />
                        </>
                      )}
                    </>
                  )}
                  {latest && range && (
                    <details
                      open={
                        !!plan.reason &&
                        ['choose_range', 'confirm_original_targets'].includes(plan.reason)
                      }
                    >
                      <summary>
                        {cal
                          ? 'Practice range · ' + cal.lowest_note + ' – ' + cal.highest_note
                          : 'Set my practice range'}
                      </summary>
                      <div className="stack">
                        <p>
                          Latest test · {latest.lowest_note} to {latest.highest_note}. Your current
                          practice range stays in place until you change it.
                        </p>
                        <Pair
                          range={range}
                          set={set}
                          min={midi(latest.lowest_note)}
                          max={midi(latest.highest_note)}
                        />
                        <B
                          disabled={range[0] >= range[1] || working || !!pending}
                          onClick={() => run(() => select(latest.id, ...range.map(note)))}
                        >
                          Use this range
                        </B>
                      </div>
                    </details>
                  )}
                </>
              )}
              {record && owned && (
                <details open={!!plan && !latest}>
                  <summary>Use this device’s result</summary>
                  <div className="stack">
                    <p>
                      Save {record.range.map(note).join(' to ')}, span and test method to your account
                      and practice from{' '}
                      {(record.practice || suggest(record.range)).map(note).join(' to ')}?
                    </p>
                    <B disabled={working || !!pending || !owned} onClick={() => run(save)}>
                      Save and use my range
                    </B>
                  </div>
                </details>
              )}
              {pending && (
                <B main disabled={working} onClick={() => submit(pending, true)}>
                  Retry this save
                </B>
              )}
              <p role="status">{message}</p>
              {hist && (
                <>
                  <h3>Practice history</h3>
                  {hist.changes?.map((x, i) => (
                    <p key={i}>
                      {x.target} · {cents(x.first)} → {cents(x.final)} · {Math.abs(x.closer_by)}¢{' '}
                      {x.closer_by < 0 ? 'farther' : x.closer_by ? 'closer' : 'change'}
                    </p>
                  ))}
                  <details>
                    <summary>Review recent takes</summary>
                    {hist.recent.map((row, i) => (
                      <Report key={i} row={row} />
                    ))}
                  </details>
                </>
              )}
              {!owned && !waiting && <a href="/pricing/">Review practice options</a>}
              {owned && u.plans.some((x) => x.plan !== 'range-program') && (
                <a href="/api/pay/portal" rel="nofollow">
                  Manage subscription
                </a>
              )}
              <details>
                <summary>Account and data</summary>
                    <p><a href="/contact/">Request account closure</a> · <a href="/cookies/">Clear browser results</a></p>
                <div className="stack">
                  <a href="/api/me/export" download="practice.json">
                    Export my data
                  </a>
                  {remove ? (
                    <>
                      <p>
                        Delete your saved results and practice history? This cannot be undone. Your
                        subscription, past charges and usage stay unchanged.
                      </p>
                      <B onClick={() => ask(false)}>Keep my data</B>
                      <B
                        disabled={working}
                        onClick={() =>
                          run(async () => {
                            await api('me/practice', { confirm: 'DELETE_MY_PRACTICE' }, 'DELETE')
                            ask(false)
                            keep(null)
                            await refresh()
                            tell('Account practice data deleted. Device history is separate.')
                          })
                        }
                      >
                        Confirm permanent deletion
                      </B>
                    </>
                  ) : (
                    <B onClick={() => ask(true)}>Delete practice data</B>
                  )}
                  <B
                    onClick={() =>
                      run(async () => {
                        await api('auth/logout', {})
                        location.replace('/')
                      })
                    }
                  >
                    Sign out
                  </B>
                </div>
              </details>
            </>
          )
        )}
        <p><a href="/refund/">Request a refund</a> · <a href="/contact/">Billing help</a></p>
            <a href="/">Measure my range</a>
      </div>
    </section>
  )
}
