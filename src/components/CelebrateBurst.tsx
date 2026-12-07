import { useEffect } from 'react'
import { CELEBRATE_MS, type CelebrateEvent } from '../types/celebrate'

const BITS = [
  { emoji: '⭐', x: 10, delay: 0 },
  { emoji: '✨', x: 24, delay: 0.08 },
  { emoji: '🎉', x: 40, delay: 0.12 },
  { emoji: '💛', x: 55, delay: 0.04 },
  { emoji: '🌟', x: 70, delay: 0.16 },
  { emoji: '🚀', x: 18, delay: 0.22 },
  { emoji: '🎈', x: 48, delay: 0.18 },
  { emoji: '😄', x: 82, delay: 0.1 },
  { emoji: '🤖', x: 34, delay: 0.26 },
  { emoji: '💥', x: 66, delay: 0.3 },
]

interface CelebrateBurstProps {
  event: CelebrateEvent
  onDone: () => void
}

export function CelebrateBurst({ event, onDone }: CelebrateBurstProps) {
  useEffect(() => {
    const id = window.setTimeout(onDone, CELEBRATE_MS)
    return () => window.clearTimeout(id)
  }, [event.key, onDone])

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 animate-celebrate-flash bg-amber-200/30" />
      <div className="absolute inset-x-0 top-4 flex justify-center px-3">
        <span className="animate-celebrate-badge rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400 px-5 py-2 font-display text-base font-black text-slate-900 shadow-lg shadow-amber-500/50 sm:text-lg">
          {event.label}
        </span>
      </div>
      {BITS.map((bit, i) => (
        <span
          key={`${event.key}-${i}`}
          className="absolute bottom-[16%] animate-celebrate-bit text-3xl"
          style={{
            left: `${bit.x}%`,
            animationDelay: `${bit.delay}s`,
          }}
        >
          {bit.emoji}
        </span>
      ))}
    </div>
  )
}
