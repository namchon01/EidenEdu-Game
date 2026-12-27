import { useEffect } from 'react'
import { isAudioUnlocked, setMuted, unlockAudio } from './soundEngine'

/**
 * Keeps the audio engine in sync with the parent-controlled sound toggle and
 * arms the AudioContext on the first interaction (and after iOS background
 * interruptions), which mobile browsers require.
 */
export function useSoundSync(soundOn: boolean) {
  useEffect(() => {
    setMuted(!soundOn)
  }, [soundOn])

  useEffect(() => {
    let listening = false

    const opts: AddEventListenerOptions = { capture: true, passive: true }
    // Use activation-granting release/click events (pointerdown/touchstart do not unlock
    // AudioContext in iOS Safari or mobile Chrome and can leave resume() pending).
    const events = ['touchend', 'pointerup', 'click', 'keydown'] as const

    const remove = () => {
      if (!listening) return
      listening = false
      for (const type of events) window.removeEventListener(type, unlock, opts)
    }

    const add = () => {
      if (listening) return
      listening = true
      for (const type of events) window.addEventListener(type, unlock, opts)
    }

    const unlock = (event: Event) => {
      // Let SoundToggle handle its own first-tap unlock check without capture racing ahead.
      if (
        event.target instanceof Element &&
        event.target.closest('[data-sound-toggle]')
      ) {
        return
      }
      void unlockAudio().then((ok) => {
        if (ok) remove()
      })
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !isAudioUnlocked()) {
        add()
      }
    }

    add()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      remove()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])
}
