/**
 * Lightweight Korean voice announcer backed by the Web Speech API.
 * Mirrors the sound engine's mute state and handles mobile Safari / Chrome
 * user-gesture unlocking safely so missing TTS never interrupts gameplay.
 */

let voiceMuted = false
let voiceUnlocked = false
let cachedVoice: SpeechSynthesisVoice | null = null
let pendingSpeakTimer: number | null = null

function getSynth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  return window.speechSynthesis
}

function pickKoreanVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  try {
    const voices = synth.getVoices()
    if (!voices.length) return cachedVoice

    const koVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ko'))
    if (!koVoices.length) return null

    // Prefer natural Korean voices commonly installed on iOS, Android, macOS, and Chrome.
    const preferred =
      koVoices.find((v) => /yuna|sora|google|samsung|sunhi|injoon/i.test(v.name)) ??
      koVoices.find((v) => v.localService) ??
      koVoices[0]!

    cachedVoice = preferred
    return preferred
  } catch {
    return cachedVoice
  }
}

function stripEmoji(text: string): string {
  return text
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function clearPendingSpeak() {
  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer)
    pendingSpeakTimer = null
  }
}

/**
 * Primes speechSynthesis inside a user gesture so later timed stage cues can
 * speak reliably on mobile Safari and Android browsers.
 */
export function unlockVoice() {
  const synth = getSynth()
  if (!synth) return
  try {
    if (!cachedVoice) {
      pickKoreanVoice(synth)
      if ('onvoiceschanged' in synth && !synth.onvoiceschanged) {
        synth.onvoiceschanged = () => {
          pickKoreanVoice(synth)
        }
      }
    }
    if (voiceUnlocked) return
    voiceUnlocked = true

    // A silent empty utterance inside the gesture call stack unlocks iOS Safari TTS.
    if (typeof SpeechSynthesisUtterance !== 'undefined' && !synth.speaking) {
      const primer = new SpeechSynthesisUtterance(' ')
      primer.lang = 'ko-KR'
      primer.volume = 0
      primer.rate = 10
      synth.speak(primer)
    }
  } catch {
    // Ignore — visual captions and SFX continue working normally.
  }
}

export function stopSpeech() {
  clearPendingSpeak()
  const synth = getSynth()
  if (!synth) return
  try {
    if (synth.speaking || synth.pending) {
      synth.cancel()
    }
  } catch {
    // Ignore browser TTS cancellation errors.
  }
}

export function setVoiceMuted(muted: boolean) {
  voiceMuted = muted
  if (muted) stopSpeech()
}

export interface SpeakOptions {
  rate?: number
  pitch?: number
  volume?: number
}

/** Speaks a Korean action message clearly for kids, cancelling any prior line. */
export function speakKorean(rawText: string, opts: SpeakOptions = {}) {
  if (voiceMuted) return
  const synth = getSynth()
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return

  const text = stripEmoji(rawText)
  if (!text) return

  clearPendingSpeak()

  const doSpeak = () => {
    if (voiceMuted) return
    try {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = 'ko-KR'
      const voice = pickKoreanVoice(synth)
      if (voice) utterance.voice = voice
      utterance.rate = opts.rate ?? 1.04
      utterance.pitch = opts.pitch ?? 1.14
      utterance.volume = opts.volume ?? 1
      synth.speak(utterance)
    } catch {
      // Never block animations if TTS fails.
    }
  }

  try {
    if (synth.speaking || synth.pending) {
      synth.cancel()
      // Brief pause after cancel avoids dropped utterances on Android Chrome / WebViews.
      pendingSpeakTimer = window.setTimeout(() => {
        pendingSpeakTimer = null
        doSpeak()
      }, 45)
      return
    }
  } catch {
    // Fall through to speak.
  }

  doSpeak()
}
