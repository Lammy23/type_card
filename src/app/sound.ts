import { useSyncExternalStore } from 'react'
import { getSettings, onSettingsChange, updateSettings } from '../settings.ts'

/**
 * The sounds of typing: a soft click for each key, a duller one for a key
 * that was blocked, a small rising note when a card is done and a low one
 * for a miss. They are made on the spot from short bursts of noise and plain
 * tones, so there are no sound files to ship. One switch in the settings
 * mutes them all. Another makes the note for a clean answer climb for as long
 * as a streak of them holds.
 */
export type Sound = 'key' | 'blocked' | 'hit' | 'miss'

export function setMuted(next: boolean): void {
  updateSettings({ sound: !next })
}

/** Whether sound is muted, kept up to date wherever it is shown. */
export function useMuted(): boolean {
  return useSyncExternalStore(onSettingsChange, () => !getSettings().sound)
}

/**
 * How many semitones the note for a clean answer is raised at each length of
 * streak. It climbs a five-note scale, which sounds like a tune going up
 * rather than a siren, and stops a little over an octave up, before it gets shrill.
 */
const CLIMB = [0, 2, 4, 7, 9, 12, 14]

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

/**
 * `streak` is how many clean answers in a row this one makes, for a hit. The
 * first sounds as it always did, and each one after it a step higher. Every
 * fifth in a row gets a second, brighter note on top.
 */
export function play(sound: Sound, streak = 0): void {
  if (!getSettings().sound) return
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
    case 'hit': {
      const steps = getSettings().streakSound ? CLIMB[Math.min(Math.max(streak, 1), CLIMB.length) - 1] : 0
      const lift = 2 ** (steps / 12)
      note(ctx, 660 * lift, 990 * lift, 0.07, 0.14)
      if (getSettings().streakSound && streak > 0 && streak % 5 === 0) note(ctx, 1320 * lift, 1980 * lift, 0.035, 0.3)
      break
    }
    case 'miss':
      note(ctx, 220, 165, 0.09, 0.26)
      break
  }
}
