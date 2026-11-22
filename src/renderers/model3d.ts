import type { Deck, Item } from '../core/sets/types.ts'
import type { Stage3D } from './model3d-stage.ts'
import { swaySeconds } from '../settings.ts'
import type { PromptRenderer, RenderSlot } from './types.ts'

/**
 * A part of the set's 3D scene, lit up, with the rest of the scene ghosted
 * around it. Recall looks from a different side than the study rounds did,
 * so it is the bone that is remembered and not the picture.
 *
 * A model on a card is never quite still. It sways slowly about its view, a
 * little differently each time, so its depth shows without the viewer having
 * to turn it. The sway is small enough that the view still reads as the side
 * it is. Its speed is a setting, and it stops for anyone who has asked their
 * system for less motion.
 *
 * The scene is loaded once for the whole set. Each card is a 2D canvas that
 * the scene is drawn onto, so any number of cards share one WebGL context.
 */
export const model3dRenderer: PromptRenderer = {
  type: 'model3d',

  async preload(deck) {
    const url = deck.scene?.url
    if (url) await stageFor(url)
  },

  show(el, { deck, item }, slot, stage) {
    el.dataset.prompt = 'model3d'
    delete el.dataset.size
    delete el.dataset.compare
    const prompt = item.prompt
    if (prompt.type !== 'model3d') return

    const url = deck.scene?.url
    if (!url) {
      el.replaceChildren(note(`3D scene not found: ${deck.scene?.src ?? 'the set names none'}`))
      return
    }

    // A row in a list always shows the study view. A card shows the Recall view in Recall.
    const which = slot !== 'inline' && stage === 'recall' ? 'recall' : 'study'
    const key = `${url}|${item.id}|${which}`
    const shown = el.firstElementChild
    // A card keeps its drawing as it moves from slot to slot.
    if (shown instanceof HTMLCanvasElement && shown.dataset.key === key) {
      const picture = pictures.get(shown)
      if (picture) picture.slot = slot
      return
    }

    const canvas = document.createElement('canvas')
    canvas.className = 'prompt-model'
    canvas.dataset.key = key
    canvas.dataset.pending = 'true'
    el.replaceChildren(canvas)

    stageFor(url).then(
      (scene) => {
        const absent = prompt.targets.filter((name) => !scene.parts.has(name))
        if (absent.length) {
          canvas.replaceWith(note(`Not in the 3D scene: ${absent.join(', ')}`))
          return
        }
        const now = performance.now()
        pictures.set(canvas, {
          scene,
          deck,
          item,
          which,
          slot,
          turn: { yaw: 0, pitch: 0 },
          queued: false,
          phase: Math.random() * Math.PI * 2,
          pace: 0.85 + Math.random() * 0.3,
          born: now,
          heldAt: -Infinity,
        })
        resizes.observe(canvas)
        paint(canvas)
        // A thumbnail in a list stays still. Fourteen of them swaying would be a lot.
        if (slot !== 'inline') animate(canvas)
      },
      (error: unknown) => {
        canvas.replaceWith(note(`3D scene could not be loaded: ${deck.scene?.src} (${error instanceof Error ? error.message : String(error)})`))
      },
    )
  },

  turn(el, dx, dy) {
    const canvas = el.firstElementChild
    const picture = canvas instanceof HTMLCanvasElement ? pictures.get(canvas) : undefined
    if (!picture || !(canvas instanceof HTMLCanvasElement)) return
    // The model follows the hand: dragging right brings its left side round.
    picture.turn = { yaw: picture.turn.yaw - dx * 0.01, pitch: picture.turn.pitch + dy * 0.01 }
    picture.heldAt = performance.now()
    if (moving.has(canvas) || picture.queued) return
    picture.queued = true
    requestAnimationFrame(() => {
      picture.queued = false
      paint(canvas, true)
    })
  },

  dispose() {
    stages.clear()
  },
}

interface Picture {
  scene: Stage3D
  deck: Deck
  item: Item
  which: 'study' | 'recall'
  /** How far it has been turned by hand, in radians. A new card starts unturned. */
  turn: { yaw: number; pitch: number }
  /** A redraw is waiting for the next frame. */
  queued: boolean
  /** Where the card is. Only the current card is redrawn on every frame. */
  slot: RenderSlot
  /** What makes this card's sway its own: where in the swing it starts, and how fast it goes. */
  phase: number
  pace: number
  /** When the card was first drawn, and when it was last turned by hand, in page time. */
  born: number
  heldAt: number
}

/** The furthest the sway goes either way, in radians: about 17 degrees round and 5 up and down. */
const SWAY_ROUND = 0.3
const SWAY_TIP = 0.085

/**
 * How far the model has swung at `now`. A slow swing with a slower, smaller
 * one laid over it, so it reads as idle movement and not as a pendulum. How
 * long a swing takes is the person's choice in the settings. It eases in on
 * a new card, and holds off for a moment after a drag.
 */
function swayOf(picture: Picture, now: number): { yaw: number; pitch: number } {
  const seconds = swaySeconds()
  if (seconds <= 0) return { yaw: 0, pitch: 0 }
  // How far round the swing the card is, in radians. Each card goes at its own pace.
  const angle = (((now - picture.born) / 1000) * picture.pace * Math.PI * 2) / seconds
  const ease = (ms: number, over: number) => Math.max(0, Math.min(1, ms / over))
  const strength = ease(now - picture.born, 900) * ease(now - picture.heldAt - 1200, 1500)
  const p = picture.phase
  return {
    yaw: strength * SWAY_ROUND * (0.8 * Math.sin(angle + p) + 0.2 * Math.sin(angle * 0.37 + p * 2.3)),
    pitch: strength * SWAY_TIP * (0.75 * Math.sin(angle * 0.61 + p * 1.6) + 0.25 * Math.sin(angle * 0.23 + p)),
  }
}

/** The cards that are swaying, drawn by one loop. */
const moving = new Set<HTMLCanvasElement>()
const stillness = window.matchMedia('(prefers-reduced-motion: reduce)')
let frame = 0

function animate(canvas: HTMLCanvasElement): void {
  if (stillness.matches || swaySeconds() <= 0) return
  moving.add(canvas)
  if (moving.size === 1) requestAnimationFrame(tick)
}

function tick(now: number): void {
  frame++
  let turn = 0
  for (const canvas of moving) {
    const picture = pictures.get(canvas)
    if (!picture || !canvas.isConnected || stillness.matches) {
      moving.delete(canvas)
      continue
    }
    // Switched to Still in the settings: come to rest on the plain view.
    if (swaySeconds() <= 0) {
      moving.delete(canvas)
      paint(canvas, true, now)
      continue
    }
    // The current card moves on every frame. Its neighbours are small and
    // dimmed, so they take turns and move on every third.
    if (picture.slot === 'current' || (frame + turn++) % 3 === 0) paint(canvas, true, now)
  }
  if (moving.size > 0) requestAnimationFrame(tick)
}

/** One loaded scene for each GLB, shared by every card of its set. */
const stages = new Map<string, Promise<Stage3D>>()
/** What each canvas on the page is showing, so it can be drawn again at a new size. */
const pictures = new WeakMap<HTMLCanvasElement, Picture>()

function stageFor(url: string): Promise<Stage3D> {
  let stage = stages.get(url)
  if (!stage) {
    stage = import('./model3d-stage.ts').then((module) => module.loadStage(url))
    stages.set(url, stage)
    // A failed load is not remembered, so the next card tries again.
    stage.catch(() => stages.delete(url))
  }
  return stage
}

/** Draw a canvas at the size the page has given it, sharp on any screen. */
function paint(canvas: HTMLCanvasElement, again = false, now = performance.now()): void {
  const picture = pictures.get(canvas)
  if (!picture || picture.item.prompt.type !== 'model3d') return
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.round(canvas.clientWidth * scale)
  const height = Math.round(canvas.clientHeight * scale)
  if (width === 0 || height === 0) return
  const sized = canvas.width === width && canvas.height === height
  if (sized && !again && !canvas.dataset.pending) return

  // Setting a canvas's size clears it, so it is only set when it changes.
  if (!sized) {
    canvas.width = width
    canvas.height = height
  }
  const style = getComputedStyle(canvas)
  picture.scene.draw(canvas, {
    targets: picture.item.prompt.targets,
    views: picture.item.prompt.views,
    which: picture.which,
    closest: picture.deck.scene?.closest,
    alone: picture.deck.scene?.alone,
    frame: picture.deck.scene?.frame,
    // Every theme gives these, so a model is drawn in the theme's colours and none of its own.
    edge: style.getPropertyValue('--model-edge').trim(),
    turn: moving.has(canvas) ? add(picture.turn, swayOf(picture, now)) : picture.turn,
    solid:
      style.getPropertyValue(picture.deck.scene?.alone ? '--model-fill' : '--bone').trim(),
    ghost: style.getPropertyValue('--ghost').trim(),
  })
  delete canvas.dataset.pending
}

const add = (a: { yaw: number; pitch: number }, b: { yaw: number; pitch: number }) => ({ yaw: a.yaw + b.yaw, pitch: a.pitch + b.pitch })

/** The picture is sized by the page, so it is drawn again when the page changes its mind. */
const resizes = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const canvas = entry.target as HTMLCanvasElement
    if (canvas.isConnected) paint(canvas)
    else resizes.unobserve(canvas)
  }
})

function note(text: string): HTMLElement {
  const el = document.createElement('span')
  el.className = 'prompt-missing'
  el.textContent = text
  return el
}
