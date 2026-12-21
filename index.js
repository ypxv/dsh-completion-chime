import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const CHIME_FILE = fileURLToPath(new URL('./assets/chime.wav', import.meta.url))
const PLAYER_TIMEOUT_MS = 10_000
const PLAYER_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$player = New-Object System.Media.SoundPlayer -ArgumentList $env:DSH_COMPLETION_CHIME_FILE',
  'try { $player.PlaySync() } finally { $player.Dispose() }',
].join('; ')

/** Whether an event is a normally completed turn of a top-level conversation. */
export function isChimeCandidate(session, event) {
  if (event?.type !== 'turn/end' || event.data?.reason?.kind !== 'completed') return false
  const header = session?.header
  if (header?.origin === 'subagent') return false
  if (typeof header?.delegationDepth === 'number' && header.delegationDepth > 0) return false
  return true
}

/**
 * Whether a committed session event is a completed, visible top-level reply.
 * Subagent runs share this event feed but must not chime.
 */
export async function shouldChime(session, event) {
  if (!isChimeCandidate(session, event)) return false
  return await turnHasAssistantReply(session, event.data.turn, event.seq)
}

/**
 * Look in the durable log rather than a listener-owned cache, so a turn that
 * was already streaming when the plugin loaded is still recognised.
 * Uses the asynchronous reader; the synchronous snapshot readers are deprecated.
 */
export async function turnHasAssistantReply(session, turn, endSeq) {
  if (typeof session?.readEvents !== 'function') return false
  let events
  try {
    const end = typeof endSeq === 'number' ? endSeq + 1 : session.seq
    events = await session.readEvents(0, end)
  } catch {
    return false
  }
  if (!Array.isArray(events)) return false
  for (let index = events.length - 1; index >= 0; index--) {
    const entry = events[index]
    if (typeof endSeq === 'number' && typeof entry?.seq === 'number' && entry.seq > endSeq) continue
    if (entry?.type === 'turn/start' && entry.data?.turn === turn) return false
    if (entry?.type !== 'assistant/message' || entry.data?.turn !== turn) continue
    if (hasVisibleReply(entry)) return true
  }
  return false
}

/** Text, images, or files count as a reply; tool calls and reasoning alone do not. */
export function hasVisibleReply(event) {
  const content = event?.data?.message?.content
  if (!Array.isArray(content)) return false
  return content.some(block => {
    if (block?.type === 'text') return typeof block.text === 'string' && block.text.trim().length > 0
    return block?.type === 'image' || block?.type === 'file'
  })
}

function warn(ctx, message) {
  try {
    if (typeof ctx?.logger?.warn === 'function') ctx.logger.warn(message)
    else console.warn(message)
  } catch {
    // A logging failure must never interfere with the agent turn.
  }
}

function playChime(ctx, players) {
  if (process.platform !== 'win32') return
  const root = process.env.SystemRoot || 'C:\\Windows'
  const powershell = `${root}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
  let child
  try {
    child = spawn(powershell, [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-WindowStyle',
      'Hidden',
      '-Command',
      PLAYER_SCRIPT,
    ], {
      env: { ...process.env, DSH_COMPLETION_CHIME_FILE: CHIME_FILE },
      stdio: 'ignore',
      windowsHide: true,
    })
  } catch (error) {
    warn(ctx, `completion-chime: could not start playback: ${error?.message ?? error}`)
    return
  }

  players.add(child)
  let timer
  const release = () => {
    if (timer !== undefined) clearTimeout(timer)
    players.delete(child)
  }
  child.once('error', error => {
    release()
    warn(ctx, `completion-chime: playback failed: ${error?.message ?? error}`)
  })
  child.once('close', (code, signal) => {
    release()
    if (typeof code === 'number' && code !== 0) {
      warn(ctx, `completion-chime: playback process exited with code ${code}${signal ? ` (${signal})` : ''}`)
    }
  })
  timer = setTimeout(() => {
    if (!players.delete(child)) return
    try { child.kill() } catch { /* already gone */ }
  }, PLAYER_TIMEOUT_MS)
  timer.unref?.()
  child.unref()
}

export function apply(ctx) {
  const players = new Set()
  let disposed = false
  ctx.effect(() => {
    const stop = ctx.on('session/event', (session, event) => {
      try {
        if (!isChimeCandidate(session, event)) return
        void shouldChime(session, event).then(play => {
          if (play && !disposed) playChime(ctx, players)
        }).catch(error => {
          warn(ctx, `completion-chime: ${error?.message ?? error}`)
        })
      } catch (error) {
        warn(ctx, `completion-chime: ${error?.message ?? error}`)
      }
    })
    return () => {
      disposed = true
      if (typeof stop === 'function') stop()
      for (const child of players) {
        try { child.kill() } catch { /* already gone */ }
      }
      players.clear()
    }
  }, 'completion-chime: playback')
}
