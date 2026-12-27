import { playSfx, unlockAudio, type SfxName } from './soundEngine'
import { speakKorean, stopSpeech } from './voice'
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

/** Cancels any pending single-mission celebration SFX and voice cues. */
export function stopCelebrate() {
  for (const id of activeCelebrateTimers) window.clearTimeout(id)
  activeCelebrateTimers.clear()
  stopSpeech()
}

/** Plays a short kid-friendly SFX chain (and optional Korean voice line) for a single mission victory move. */
export function playCelebrate(
  action: CelebrateAction,
  delayMs = 0,
  voiceMessage?: string,
): () => void {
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

  if (voiceMessage) {
    const voiceId = window.setTimeout(() => {
      activeCelebrateTimers.delete(voiceId)
      speakKorean(voiceMessage)
    }, delayMs + 80)
    activeCelebrateTimers.add(voiceId)
    timers.push(voiceId)
  }

  return () => {
    for (const id of timers) {
      window.clearTimeout(id)
      activeCelebrateTimers.delete(id)
    }
    stopSpeech()
  }
}

/**
 * Synced to HeroActionShow's 13-second 4-stage choreography:
 * 0.0–3.0s Jump | 3.0–6.0s Spin | 6.0–9.6s Dance | 9.6–13.0s Rocket Launch
 */
const HERO_SHOW_CUES: Array<{ at: number; sfx: SfxName }> = [
  // Stage 1 (0–3.0s): Power-up crouch + 3 springy jumps
  { at: 0, sfx: 'powerUp' },
  { at: 320, sfx: 'sparkle' },
  { at: 680, sfx: 'boing' },
  { at: 1520, sfx: 'boing' },
  { at: 2320, sfx: 'cheer' },

  // Stage 2 (3.0–6.0s): Heroic double 360° spin
  { at: 3000, sfx: 'whoosh' },
  { at: 3900, sfx: 'sparkle' },
  { at: 4550, sfx: 'whoosh' },
  { at: 5300, sfx: 'yay' },

  // Stage 3 (6.0–9.6s): Rhythmic 8-beat victory dance
  { at: 6000, sfx: 'yay' },
  { at: 6650, sfx: 'wiggle' },
  { at: 7300, sfx: 'sparkle' },
  { at: 7950, sfx: 'wiggle' },
  { at: 8650, sfx: 'complete' },

  // Stage 4 (9.6–13.0s): Rocket booster ignition, hover, and blast-off
  { at: 9600, sfx: 'servo' },
  { at: 10050, sfx: 'whoosh' },
  { at: 10550, sfx: 'powerUp' },
  { at: 11450, sfx: 'whoosh' },
  { at: 12150, sfx: 'sparkle' },
]

/**
 * Plays a 13-second celebratory audio show synced to the full-screen robot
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
