import { playSfx, unlockAudio, type SfxName } from './soundEngine'
import { speakEnglish, stopSpeech } from './voice'
import type { CelebrateAction } from '../types/celebrate'

const ACTION_SOUNDS: Record<CelebrateAction, SfxName[]> = {
  jump: ['complete', 'boing', 'cheer'],
  spin: ['complete', 'whoosh', 'yay'],
  wave: ['complete', 'sparkle', 'cheer'],
  dance: ['complete', 'yay', 'wiggle'],
  boost: ['complete', 'whoosh', 'sparkle'],
  wiggle: ['complete', 'wiggle', 'boing'],
}

const activeCelebrateTimers = new Set<number>()

function scheduleCelebrate(fn: () => void, ms: number) {
  const id = window.setTimeout(() => {
    activeCelebrateTimers.delete(id)
    fn()
  }, ms)
  activeCelebrateTimers.add(id)
  return id
}

/** Cancels any pending celebration/fanfare SFX and voice cues. */
export function stopCelebrate() {
  for (const id of activeCelebrateTimers) window.clearTimeout(id)
  activeCelebrateTimers.clear()
  stopSpeech()
}

/** Mechanical part-docking SFX chain for 2D fallback (3D mode runs via useAssembly.flyIn). */
export function playDockingSfx() {
  void unlockAudio()
  playSfx('servo')
  scheduleCelebrate(() => playSfx('clank'), 110)
  scheduleCelebrate(() => playSfx('lock'), 220)
  scheduleCelebrate(() => playSfx('powerUp'), 340)
}

/** Plays a short kid-friendly SFX chain (and optional English voice line) for a single mission victory move. */
export function playCelebrate(
  action: CelebrateAction,
  delayMs = 0,
  voiceMessage?: string,
): () => void {
  stopCelebrate()
  void unlockAudio()
  const sounds = ACTION_SOUNDS[action]
  const timers = sounds.map((name, i) =>
    scheduleCelebrate(() => playSfx(name), delayMs + i * 240),
  )

  if (voiceMessage) {
    const voiceId = scheduleCelebrate(() => speakEnglish(voiceMessage), delayMs + 120)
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
 * Plays the mission-complete success fanfare right after the 7th part locks on,
 * with tactile victory vibration and an English completion callout before the
 * full-screen HeroActionShow launches.
 */
export function playMissionCompleteFanfare(delayMs = 380, voiceMessage?: string) {
  void unlockAudio()
  scheduleCelebrate(() => {
    playSfx('fanfare')
    navigator.vibrate?.([60, 40, 60, 40, 180])
  }, delayMs)

  if (voiceMessage) {
    scheduleCelebrate(() => speakEnglish(voiceMessage), delayMs + 320)
  }
}

/**
 * Synced to HeroActionShow's 14-second 4-stage choreography:
 * 0.0–3.2s Jump | 3.2–6.4s Spin | 6.4–10.2s Dance | 10.2–14.0s Rocket Launch
 */
const HERO_SHOW_CUES: Array<{ at: number; sfx: SfxName }> = [
  // Stage 1 (0–3.2s): Deep crouch + 3 parabolic jumps
  { at: 0, sfx: 'powerUp' },
  { at: 460, sfx: 'boing' },
  { at: 1360, sfx: 'boing' },
  { at: 2260, sfx: 'boing' },
  { at: 2720, sfx: 'cheer' },

  // Stage 2 (3.2–6.4s): 3x 360° heroic showcase spin + hero pose landing
  { at: 3200, sfx: 'whoosh' },
  { at: 4050, sfx: 'sparkle' },
  { at: 4800, sfx: 'whoosh' },
  { at: 5750, sfx: 'lock' },

  // Stage 3 (6.4–10.2s): Two-part victory dance (disco groove -> wave & shimmy)
  { at: 6400, sfx: 'yay' },
  { at: 7100, sfx: 'wiggle' },
  { at: 7850, sfx: 'sparkle' },
  { at: 8550, sfx: 'wiggle' },
  { at: 9350, sfx: 'complete' },

  // Stage 4 (10.2–14.0s): Ignition crouch -> rocket hover -> blast-off surge
  { at: 10200, sfx: 'servo' },
  { at: 10900, sfx: 'whoosh' },
  { at: 11350, sfx: 'powerUp' },
  { at: 12350, sfx: 'whoosh' },
  { at: 13100, sfx: 'sparkle' },
]

/**
 * Plays a 14-second celebratory audio show synced to the full-screen robot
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
