import { playSfx, unlockAudio, type SfxName } from './soundEngine'
import type { CelebrateAction } from '../types/celebrate'

const ACTION_SOUNDS: Record<CelebrateAction, SfxName[]> = {
  jump: ['boing', 'cheer'],
  spin: ['whoosh', 'yay'],
  wave: ['servo', 'sparkle', 'cheer'],
  dance: ['yay', 'wiggle', 'sparkle'],
  boost: ['whoosh', 'sparkle', 'cheer'],
  wiggle: ['wiggle', 'boing'],
}

const activeCelebrateTimers = new Set<number>()

/** Cancels any pending single-mission celebration SFX cues. */
export function stopCelebrate() {
  for (const id of activeCelebrateTimers) window.clearTimeout(id)
  activeCelebrateTimers.clear()
}

/** Plays a short kid-friendly SFX chain for a single mission victory move. */
export function playCelebrate(action: CelebrateAction, delayMs = 0): () => void {
  stopCelebrate()
  void unlockAudio()
  const sounds = ACTION_SOUNDS[action]
  const timers = sounds.map((name, i) => {
    const id = window.setTimeout(() => {
      activeCelebrateTimers.delete(id)
      playSfx(name)
    }, delayMs + i * 210)
    activeCelebrateTimers.add(id)
    return id
  })
  return () => {
    for (const id of timers) {
      window.clearTimeout(id)
      activeCelebrateTimers.delete(id)
    }
  }
}

const HERO_SHOW_CUES: Array<{ at: number; sfx: SfxName }> = [
  { at: 0, sfx: 'powerUp' },
  { at: 180, sfx: 'sparkle' },
  { at: 550, sfx: 'boing' },
  { at: 950, sfx: 'boing' },
  { at: 1120, sfx: 'cheer' },
  { at: 1450, sfx: 'whoosh' },
  { at: 1800, sfx: 'yay' },
  { at: 2550, sfx: 'wiggle' },
  { at: 2950, sfx: 'sparkle' },
  { at: 3250, sfx: 'complete' },
  { at: 3850, sfx: 'whoosh' },
  { at: 4100, sfx: 'powerUp' },
  { at: 4500, sfx: 'sparkle' },
]

/**
 * Plays a 5-second celebratory audio show synced to the full-screen robot
 * victory sequence. Returns a cleanup function that cancels queued cues.
 */
export function playHeroActionShow(): () => void {
  stopCelebrate()
  void unlockAudio()
  const timers = HERO_SHOW_CUES.map(({ at, sfx }) => window.setTimeout(() => playSfx(sfx), at))
  return () => {
    for (const id of timers) window.clearTimeout(id)
  }
}
