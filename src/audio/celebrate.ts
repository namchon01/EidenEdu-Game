import { playSfx, unlockAudio, type SfxName } from './soundEngine'
import type { CelebrateAction } from '../types/celebrate'

const ACTION_SOUNDS: Record<CelebrateAction, SfxName[]> = {
  jump: ['boing', 'cheer'],
  spin: ['whoosh', 'yay'],
  wave: ['servo', 'sparkle', 'cheer'],
  dance: ['yay', 'wiggle', 'sparkle'],
  boost: ['whoosh', 'powerUp', 'cheer'],
  wiggle: ['wiggle', 'boing'],
}

/** Plays a short kid-friendly SFX chain for a single mission victory move. */
export function playCelebrate(action: CelebrateAction) {
  void unlockAudio()
  const sounds = ACTION_SOUNDS[action]
  sounds.forEach((name, i) => {
    window.setTimeout(() => playSfx(name), i * 160)
  })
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
  void unlockAudio()
  const timers = HERO_SHOW_CUES.map(({ at, sfx }) => window.setTimeout(() => playSfx(sfx), at))
  return () => {
    for (const id of timers) window.clearTimeout(id)
  }
}
