import { setVoiceMuted, unlockVoice } from './voice'

export type SfxName =
  | 'clank'
  | 'servo'
  | 'lock'
  | 'detach'
  | 'powerUp'
  | 'complete'
  | 'fanfare'
  | 'tap'
  | 'boing'
  | 'whoosh'
  | 'cheer'
  | 'yay'
  | 'sparkle'
  | 'wiggle'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null
let silentEl: HTMLAudioElement | null = null
let lastHtmlPrimeAt = 0
let muted = false
let unlocked = false

type AudioContextCtor = typeof AudioContext

function getContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as Window & { webkitAudioContext?: AudioContextCtor }
  return window.AudioContext ?? w.webkitAudioContext ?? null
}

function resetContextRefs() {
  ctx = null
  master = null
  noise = null
  unlocked = false
}

/**
 * Generates a valid 0.5s silent 22.05kHz 16-bit mono PCM WAV data URI.
 * Playing a real HTML <audio> element inside a user gesture switches iOS
 * Safari and WKWebViews (e.g. KakaoTalk/Naver/Chrome iOS) into the media
 * playback audio session so Web Audio stays audible even with the iPhone side
 * silent switch enabled.
 */
function createSilentWavDataUri(): string {
  const sampleRate = 22050
  const numSamples = 11025 // 0.5s of silence (short enough to avoid Lock Screen controls)
  const dataSize = numSamples * 2
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i))
    }
  }

  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(36, 'data')
  view.setUint32(40, dataSize, true)

  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!)
  return `data:audio/wav;base64,${btoa(binary)}`
}

function primeHtmlAudioSession() {
  if (typeof document === 'undefined' || typeof Audio === 'undefined') return
  const now = Date.now()
  if (now - lastHtmlPrimeAt < 250) return
  try {
    if (!silentEl) {
      const el = new Audio(createSilentWavDataUri())
      el.preload = 'auto'
      el.setAttribute('playsinline', '')
      ;(el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true
      silentEl = el
    }
    if (!silentEl.paused && !silentEl.ended) return
    lastHtmlPrimeAt = now
    silentEl.currentTime = 0
    const playPromise = silentEl.play()
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {})
    }
  } catch {
    // Ignore — Web Audio resume still runs.
  }
}

function getContext(): AudioContext | null {
  if (ctx) {
    if (ctx.state === 'closed') {
      resetContextRefs()
    } else {
      return ctx
    }
  }
  const Ctor = getContextCtor()
  if (!Ctor) return null
  try {
    const nextCtx = new Ctor()
    const nextMaster = nextCtx.createGain()
    nextMaster.gain.value = muted ? 0 : 0.85

    // Soft limiter protects phone speakers and kids' ears when chords or rapid SFX overlap.
    try {
      const nextComp = nextCtx.createDynamicsCompressor()
      nextComp.threshold.value = -10
      nextComp.knee.value = 12
      nextComp.ratio.value = 8
      nextComp.attack.value = 0.003
      nextComp.release.value = 0.15
      nextMaster.connect(nextComp)
      nextComp.connect(nextCtx.destination)
    } catch {
      nextMaster.connect(nextCtx.destination)
    }

    nextCtx.onstatechange = () => {
      if (ctx !== nextCtx) return
      if (nextCtx.state === 'closed') {
        resetContextRefs()
        return
      }
      unlocked = nextCtx.state === 'running'
    }

    ctx = nextCtx
    master = nextMaster
    unlocked = nextCtx.state === 'running'
    return ctx
  } catch {
    return null
  }
}

/** iOS needs a real buffer start inside a user gesture to fully unlock audio. */
function primeSilentBuffer(c: AudioContext) {
  try {
    const buffer = c.createBuffer(1, 1, c.sampleRate)
    const src = c.createBufferSource()
    src.buffer = buffer
    src.connect(c.destination)
    src.onended = () => {
      try {
        src.disconnect()
      } catch {
        // Already disconnected.
      }
    }
    src.start(0)
  } catch {
    // Ignore — resume alone is enough on most Android browsers.
  }
}

/**
 * Ask Safari to use a media-playback session so SFX can play while the
 * hardware mute switch is on (supported on recent iOS; no-ops elsewhere).
 */
function preferPlaybackAudioSession() {
  try {
    const nav = navigator as Navigator & {
      audioSession?: { type: string }
    }
    if (nav.audioSession) nav.audioSession.type = 'playback'
  } catch {
    // Older browsers simply omit the API.
  }
}

/**
 * Never deduplicate pending resume() promises across gestures: on iOS Safari and
 * mobile Chrome, a resume() called outside a valid activation gesture (like
 * pointerdown/touchstart) stays pending forever until a fresh resume() is called
 * inside a valid gesture (touchend/click).
 */
function resumeContext(c: AudioContext): Promise<boolean> {
  if (c.state === 'running') {
    unlocked = true
    return Promise.resolve(true)
  }

  // Prime both HTML <audio> and Web Audio synchronously inside the gesture stack.
  preferPlaybackAudioSession()
  primeHtmlAudioSession()
  primeSilentBuffer(c)

  return c
    .resume()
    .then(() => {
      preferPlaybackAudioSession()
      primeSilentBuffer(c)
      unlocked = c.state === 'running'
      return unlocked
    })
    .catch(() => {
      unlocked = c.state === 'running'
      return unlocked
    })
}

/**
 * Browsers only allow audio to start from a user gesture. Call this from
 * pointer/touch/click handlers; mobile Safari also needs an HTML audio & silent buffer kick.
 */
export async function unlockAudio(): Promise<boolean> {
  preferPlaybackAudioSession()
  primeHtmlAudioSession()
  unlockVoice()
  const c = getContext()
  if (!c) return false
  if (c.state === 'running') {
    primeSilentBuffer(c)
    unlocked = true
    return true
  }
  return resumeContext(c)
}

export function isAudioUnlocked() {
  return unlocked && !!ctx && ctx.state === 'running'
}

export function setMuted(next: boolean) {
  muted = next
  setVoiceMuted(next)
  if (master && ctx && ctx.state !== 'closed') {
    master.gain.setTargetAtTime(next ? 0 : 0.85, ctx.currentTime, 0.02)
  }
}

function getNoise(c: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === c.sampleRate) return noise
  // 2 seconds of white noise (plus looping in burst) avoids premature cutoffs on long cymbals.
  const buffer = c.createBuffer(1, Math.floor(c.sampleRate * 2), c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  noise = buffer
  return buffer
}

interface ToneOptions {
  type?: OscillatorType
  from: number
  to?: number
  start: number
  duration: number
  peak: number
  attack?: number
  filter?: { type: BiquadFilterType; frequency: number; q?: number }
}

function tone(c: AudioContext, out: AudioNode, o: ToneOptions) {
  const osc = c.createOscillator()
  const gain = c.createGain()
  const t0 = c.currentTime + o.start + 0.005
  const attack = Math.min(o.attack ?? 0.008, o.duration * 0.5)

  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.from, t0)
  if (o.to !== undefined && o.to !== o.from) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t0 + o.duration)
  }

  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.peak), t0 + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.duration)

  let biquad: BiquadFilterNode | null = null
  let node: AudioNode = gain
  if (o.filter) {
    biquad = c.createBiquadFilter()
    biquad.type = o.filter.type
    biquad.frequency.value = o.filter.frequency
    if (o.filter.q !== undefined) biquad.Q.value = o.filter.q
    gain.connect(biquad)
    node = biquad
  }

  osc.connect(gain)
  node.connect(out)
  osc.onended = () => {
    try {
      osc.disconnect()
      gain.disconnect()
      biquad?.disconnect()
    } catch {
      // Ignore already-disconnected nodes.
    }
  }
  osc.start(t0)
  osc.stop(t0 + o.duration + 0.05)
}

interface BurstOptions {
  start: number
  duration: number
  peak: number
  filter: { type: BiquadFilterType; frequency: number; q?: number }
  sweepTo?: number
}

function burst(c: AudioContext, out: AudioNode, o: BurstOptions) {
  const src = c.createBufferSource()
  const gain = c.createGain()
  const biquad = c.createBiquadFilter()
  const t0 = c.currentTime + o.start + 0.005
  const attack = Math.min(0.006, o.duration * 0.5)

  src.buffer = getNoise(c)
  src.loop = true
  biquad.type = o.filter.type
  biquad.frequency.setValueAtTime(o.filter.frequency, t0)
  if (o.filter.q !== undefined) biquad.Q.value = o.filter.q
  if (o.sweepTo !== undefined) {
    biquad.frequency.exponentialRampToValueAtTime(Math.max(1, o.sweepTo), t0 + o.duration)
  }

  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.peak), t0 + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.duration)

  src.connect(biquad)
  biquad.connect(gain)
  gain.connect(out)
  src.onended = () => {
    try {
      src.disconnect()
      biquad.disconnect()
      gain.disconnect()
    } catch {
      // Ignore already-disconnected nodes.
    }
  }
  src.start(t0)
  src.stop(t0 + o.duration + 0.05)
}

const RECIPES: Record<SfxName, (c: AudioContext, out: AudioNode) => void> = {
  // Armour plates knocking together: a filtered noise hit plus two detuned
  // metallic rings so it reads as steel rather than a plain click.
  clank: (c, out) => {
    burst(c, out, {
      start: 0,
      duration: 0.13,
      peak: 0.5,
      filter: { type: 'bandpass', frequency: 2100, q: 3 },
      sweepTo: 900,
    })
    tone(c, out, { type: 'triangle', from: 430, to: 380, start: 0, duration: 0.3, peak: 0.22 })
    tone(c, out, { type: 'triangle', from: 638, to: 560, start: 0.008, duration: 0.24, peak: 0.14 })
  },

  servo: (c, out) => {
    tone(c, out, {
      type: 'sawtooth',
      from: 170,
      to: 520,
      start: 0,
      duration: 0.34,
      peak: 0.14,
      attack: 0.05,
      filter: { type: 'lowpass', frequency: 1400, q: 6 },
    })
  },

  lock: (c, out) => {
    tone(c, out, { type: 'square', from: 880, to: 820, start: 0, duration: 0.05, peak: 0.2 })
    tone(c, out, { type: 'square', from: 1380, to: 1320, start: 0.055, duration: 0.07, peak: 0.16 })
    tone(c, out, { type: 'sine', from: 1760, start: 0.055, duration: 0.16, peak: 0.08 })
  },

  detach: (c, out) => {
    tone(c, out, { type: 'triangle', from: 700, to: 170, start: 0, duration: 0.26, peak: 0.22 })
    burst(c, out, {
      start: 0.02,
      duration: 0.3,
      peak: 0.16,
      filter: { type: 'highpass', frequency: 2600 },
      sweepTo: 800,
    })
  },

  powerUp: (c, out) => {
    tone(c, out, {
      type: 'sine',
      from: 220,
      to: 880,
      start: 0,
      duration: 0.5,
      peak: 0.24,
      attack: 0.04,
    })
    tone(c, out, {
      type: 'sine',
      from: 440,
      to: 1760,
      start: 0.02,
      duration: 0.46,
      peak: 0.1,
      attack: 0.05,
    })
    burst(c, out, {
      start: 0.1,
      duration: 0.4,
      peak: 0.05,
      filter: { type: 'bandpass', frequency: 3200, q: 1.5 },
      sweepTo: 6000,
    })
  },

  complete: (c, out) => {
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((freq, i) => {
      tone(c, out, {
        type: 'triangle',
        from: freq,
        start: i * 0.11,
        duration: 0.42,
        peak: 0.2,
        attack: 0.012,
      })
    })
    notes.forEach((freq) => {
      tone(c, out, {
        type: 'sine',
        from: freq,
        start: 0.46,
        duration: 0.9,
        peak: 0.11,
        attack: 0.03,
      })
    })
  },

  // Brass-style celebration: a triplet call, a rising run, then a held chord
  // with cymbal hits on top so finishing the whole robot feels like a parade.
  fanfare: (c, out) => {
    const call = [523.25, 523.25, 698.46]
    call.forEach((freq, i) => {
      const start = i * 0.14
      tone(c, out, {
        type: 'square',
        from: freq,
        start,
        duration: i === 2 ? 0.34 : 0.13,
        peak: 0.13,
        attack: 0.014,
        filter: { type: 'lowpass', frequency: 2600, q: 0.8 },
      })
      tone(c, out, { type: 'triangle', from: freq / 2, start, duration: 0.24, peak: 0.1 })
    })

    const run = [523.25, 659.25, 783.99, 1046.5, 1318.5]
    run.forEach((freq, i) => {
      tone(c, out, {
        type: 'sawtooth',
        from: freq,
        start: 0.55 + i * 0.1,
        duration: 0.3,
        peak: 0.1,
        attack: 0.012,
        filter: { type: 'lowpass', frequency: 3400, q: 0.9 },
      })
    })

    const chord = [523.25, 659.25, 783.99, 1046.5, 1567.98]
    chord.forEach((freq) => {
      tone(c, out, {
        type: 'triangle',
        from: freq,
        start: 1.06,
        duration: 1.5,
        peak: 0.12,
        attack: 0.03,
      })
    })

    for (const start of [0, 0.28, 1.06]) {
      burst(c, out, {
        start,
        duration: start === 1.06 ? 1.1 : 0.3,
        peak: start === 1.06 ? 0.14 : 0.09,
        filter: { type: 'highpass', frequency: 3200 },
        sweepTo: 7000,
      })
    }
  },

  tap: (c, out) => {
    tone(c, out, { type: 'sine', from: 620, to: 880, start: 0, duration: 0.09, peak: 0.14 })
  },

  // Springy jump for kids — two rubbery hits then a soft landing thud.
  boing: (c, out) => {
    tone(c, out, {
      type: 'sine',
      from: 180,
      to: 520,
      start: 0,
      duration: 0.18,
      peak: 0.28,
      attack: 0.01,
    })
    tone(c, out, {
      type: 'triangle',
      from: 320,
      to: 140,
      start: 0.16,
      duration: 0.22,
      peak: 0.2,
    })
    burst(c, out, {
      start: 0.34,
      duration: 0.12,
      peak: 0.12,
      filter: { type: 'lowpass', frequency: 500 },
    })
  },

  whoosh: (c, out) => {
    burst(c, out, {
      start: 0,
      duration: 0.45,
      peak: 0.22,
      filter: { type: 'bandpass', frequency: 900, q: 0.8 },
      sweepTo: 4200,
    })
    tone(c, out, {
      type: 'sawtooth',
      from: 220,
      to: 880,
      start: 0.04,
      duration: 0.4,
      peak: 0.08,
      filter: { type: 'lowpass', frequency: 1800 },
    })
  },

  cheer: (c, out) => {
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66]
    notes.forEach((freq, i) => {
      tone(c, out, {
        type: 'triangle',
        from: freq,
        start: i * 0.07,
        duration: 0.28,
        peak: 0.18,
        attack: 0.01,
      })
    })
    burst(c, out, {
      start: 0.35,
      duration: 0.35,
      peak: 0.08,
      filter: { type: 'highpass', frequency: 2800 },
      sweepTo: 6000,
    })
  },

  yay: (c, out) => {
    const melody = [392, 523.25, 659.25, 783.99]
    melody.forEach((freq, i) => {
      tone(c, out, {
        type: 'square',
        from: freq,
        start: i * 0.12,
        duration: 0.2,
        peak: 0.12,
        filter: { type: 'lowpass', frequency: 2400 },
      })
      tone(c, out, {
        type: 'sine',
        from: freq * 2,
        start: i * 0.12,
        duration: 0.18,
        peak: 0.06,
      })
    })
  },

  sparkle: (c, out) => {
    ;[1760, 2093, 2349, 2637].forEach((freq, i) => {
      tone(c, out, {
        type: 'sine',
        from: freq,
        start: i * 0.06,
        duration: 0.16,
        peak: 0.1,
        attack: 0.004,
      })
    })
  },

  wiggle: (c, out) => {
    for (let i = 0; i < 5; i += 1) {
      tone(c, out, {
        type: 'triangle',
        from: i % 2 === 0 ? 360 : 480,
        start: i * 0.09,
        duration: 0.1,
        peak: 0.14,
      })
    }
    burst(c, out, {
      start: 0.42,
      duration: 0.18,
      peak: 0.1,
      filter: { type: 'bandpass', frequency: 1600, q: 2 },
    })
  },
}

export function playSfx(name: SfxName) {
  if (muted) return
  preferPlaybackAudioSession()
  primeHtmlAudioSession()
  const c = getContext()
  if (!c || !master) return

  const run = () => {
    if (muted || !master || c.state !== 'running') return
    try {
      RECIPES[name](c, master)
    } catch {
      // A failed sound effect should never interrupt gameplay.
    }
  }

  // Mobile Safari drops sounds scheduled before resume() finishes and can also
  // leave the context in 'interrupted' after backgrounding or phone calls.
  if (c.state !== 'running') {
    void resumeContext(c).then((ok) => {
      if (ok) run()
    })
    return
  }

  unlocked = true
  run()
}
