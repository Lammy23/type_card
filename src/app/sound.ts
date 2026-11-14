import { useSyncExternalStore } from 'react'

/**
 * The sounds of typing: a soft click for each key, a duller one for a key
 * that was blocked, a small rising note when a card is done and a low one
 * for a miss. They are made on the spot from short bursts of noise and plain
 * tones, so there are no sound files to ship. One switch mutes them all, and
 * the choice is remembered.
 */
export type Sound = 'key' | 'blocked' | 'hit' | 'miss'

const MUTE_KEY = 'typecard.sound'
const listeners = new Set<() => void>()
let muted = read()

function read(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === 'off'
  } catch {
    return false
  }
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(next: boolean): void {
  muted = next
  try {
    localStorage.setItem(MUTE_KEY, next ? 'off' : 'on')
  } catch {
    // Without storage the choice lasts until the app is closed.
  }
  for (const listener of listeners) listener()
}

/** Whether sound is muted, kept up to date wherever it is shown. */
export function useMuted(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => muted,
  )
}

let context: AudioContext | null = null
let noise: AudioBuffer | null = null

/** The audio system is only started by the first sound, which is always a key press. */
function audio(): AudioContext | null {
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
    return context
  } catch {
    return null
  }
}

/** A click: a few milliseconds of noise through a filter, dying away at once. */
function click(ctx: AudioContext, pitch: number, level: number, length: number): void {
  if (!noise) {
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.08), ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const source = ctx.createBufferSource()
  source.buffer = noise
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = pitch
  filter.Q.value = 1.4
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(level, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + length)
  source.connect(filter).connect(gain).connect(ctx.destination)
  source.start()
  source.stop(ctx.currentTime + length)
}

/** A note: one soft tone sliding from one pitch to another. */
function note(ctx: AudioContext, from: number, to: number, level: number, length: number): void {
  const tone = ctx.createOscillator()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(from, ctx.currentTime)
  tone.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + length)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(level, ctx.currentTime + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + length)
  tone.connect(gain).connect(ctx.destination)
  tone.start()
  tone.stop(ctx.currentTime + length + 0.02)
}

export function play(sound: Sound): void {
  if (muted) return
  const ctx = audio()
  if (!ctx) return
  switch (sound) {
    case 'key':
      // No two keys sound quite alike, as on a real keyboard.
      click(ctx, 2300 + Math.random() * 900, 0.16, 0.035)
      break
    case 'blocked':
      click(ctx, 420, 0.22, 0.06)
      break
    case 'hit':
      note(ctx, 660, 990, 0.07, 0.14)
      break
    case 'miss':
      note(ctx, 220, 165, 0.09, 0.26)
      break
  }
}
