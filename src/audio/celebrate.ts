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

function later(fn: () => void, ms: number) {
  return window.setTimeout(fn, ms)
}

/** Plays a short kid-friendly SFX chain for a robot victory move. */
export function playCelebrate(action: CelebrateAction) {
  void unlockAudio()
  const sounds = ACTION_SOUNDS[action]
  sounds.forEach((name, i) => {
    later(() => playSfx(name), i * 160)
  })
}
