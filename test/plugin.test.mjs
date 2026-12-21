import assert from 'node:assert/strict'
import { apply, shouldChime, isChimeCandidate, hasVisibleReply } from '../index.js'

const text = value => ({ type: 'text', text: value })
const msg = (turn, content, extra = {}) => ({
  type: 'assistant/message',
  seq: extra.seq ?? 10,
  data: { turn, step: 1, message: { role: 'assistant', content }, ...extra.data },
})
const start = (turn, seq) => ({ type: 'turn/start', seq, data: { turn } })
const end = (turn, kind = 'completed', seq = 20) => ({ type: 'turn/end', seq, data: { turn, reason: { kind } } })
const session = (events, header = {}) => ({
  header,
  seq: events.length,
  // Mirrors the supported asynchronous Session reader: half-open [from, to).
  readEvents: async (from = 0, to = events.length) => events.filter(entry => entry.seq >= from && entry.seq < to),
})
const check = async (actual, expected, label) => {
  assert.equal(await actual, expected, label)
}

// Visible reply detection.
assert.equal(hasVisibleReply(msg(1, [text('Hello')])), true)
assert.equal(hasVisibleReply(msg(1, [text('   \n\t ')])), false)
assert.equal(hasVisibleReply(msg(1, [{ type: 'reasoning', text: 'thinking' }])), false)
assert.equal(hasVisibleReply(msg(1, [{ type: 'tool-call', id: '1', name: 'bash', arguments: '{}' }])), false)
assert.equal(hasVisibleReply(msg(1, [{ type: 'image' }])), true)
assert.equal(hasVisibleReply(msg(1, [{ type: 'file' }])), true)
assert.equal(hasVisibleReply({ type: 'assistant/message', data: {} }), false)

// Normal completed reply with text.
await check(shouldChime(session([start(1, 1), msg(1, [text('Done.')], { seq: 5 }), end(1)]), end(1)), true, 'normal reply')

// Completed turn with only a tool call is not a visible reply.
await check(shouldChime(session([start(1, 1), msg(1, [{ type: 'tool-call' }], { seq: 5 }), end(1)]), end(1)), false, 'tool call only')

// Completed turn with no assistant message (e.g. empty initial decision) is silent.
await check(shouldChime(session([start(1, 1), end(1)]), end(1)), false, 'no assistant message')

// Earlier turn's reply must not count for a later empty turn.
await check(shouldChime(session([
  start(1, 1), msg(1, [text('First')], { seq: 5 }), end(1, 'completed', 6),
  start(2, 7), end(2, 'completed', 8),
]), end(2, 'completed', 8)), false, 'earlier turn reply')

// Other terminal reasons are silent even with text.
for (const kind of ['aborted', 'blocked', 'error', 'max-tokens', 'interrupted', 'forked']) {
  await check(shouldChime(session([start(1, 1), msg(1, [text('Partial')], { seq: 5 }), end(1, kind)]), end(1, kind)), false, kind)
}

// Subagent and delegated runs are silent.
const replyEvents = [start(1, 1), msg(1, [text('Child done')], { seq: 5 }), end(1)]
await check(shouldChime(session(replyEvents, { origin: 'subagent', parentSession: 'root', delegationDepth: 1 }), end(1)), false, 'subagent')
await check(shouldChime(session(replyEvents, { delegationDepth: 1 }), end(1)), false, 'delegated')
await check(shouldChime(session(replyEvents, { origin: 'side' }), end(1)), true, 'side conversation')
await check(shouldChime(session(replyEvents, { origin: 'rewind' }), end(1)), true, 'rewound conversation')

// Non-turn-end events and unrelated turns are ignored.
await check(shouldChime(session(replyEvents), msg(1, [text('Done.')], { seq: 5 })), false, 'assistant event')
await check(shouldChime(session([start(2, 1), msg(2, [text('Second')], { seq: 5 }), end(2)]), end(1)), false, 'other turn')
assert.equal(isChimeCandidate(session(replyEvents), end(1)), true)

// A turn already streaming when the plugin loaded is found from the durable log.
await check(shouldChime(session([start(1, 1), msg(1, [text('Already streaming')], { seq: 5 }), end(1)]), end(1)), true, 'mid-turn load')

// A failing or unavailable log reader is silent, never disruptive.
await check(shouldChime({ header: {}, readEvents: async () => { throw new Error('unavailable') } }, end(1)), false, 'reader failure')
await check(shouldChime({ header: {} }, end(1)), false, 'reader missing')

// Apply registers one listener and disposes cleanly.
let listener
let effectCleanup
let offCalled = false
const warnings = []
const ctx = {
  logger: { warn: message => warnings.push(message) },
  on(name, fn) {
    assert.equal(name, 'session/event')
    listener = fn
    return () => { offCalled = true }
  },
  effect(fn) {
    effectCleanup = fn()
  },
}
apply(ctx)
assert.equal(typeof listener, 'function')
assert.equal(typeof effectCleanup, 'function')
listener(session([start(1, 1), msg(1, [{ type: 'tool-call' }], { seq: 5 }), end(1)]), end(1))
await new Promise(resolve => setTimeout(resolve, 150))
assert.deepEqual(warnings, [])

if (process.argv.includes('--audio')) {
  // Exercise the real event path, including native Windows playback.
  const started = Date.now()
  listener(session(replyEvents), end(1))
  const dispatchMs = Date.now() - started
  console.log(`dispatched real chime playback in ${dispatchMs} ms`)
  assert.ok(dispatchMs < 250, 'event handling should not block the agent turn')
  await new Promise(resolve => setTimeout(resolve, 3500))
  assert.deepEqual(warnings, [], 'playback should finish without errors')
  console.log('real playback completed without plugin warnings')
}

effectCleanup()
assert.equal(offCalled, true)
console.log('all completion-chime checks passed')
