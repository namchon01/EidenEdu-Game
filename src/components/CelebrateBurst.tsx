import { useEffect } from 'react'
import type { CelebrateEvent } from '../types/celebrate'

const BITS = [
  { emoji: '⭐', x: 12, delay: 0 },
  { emoji: '✨', x: 28, delay: 0.05 },
  { emoji: '🎉', x: 45, delay: 0.08 },
  { emoji: '💛', x: 62, delay: 0.03 },
  { emoji: '🌟', x: 78, delay: 0.1 },
  { emoji: '🚀', x: 20, delay: 0.14 },
  { emoji: '🎈', x: 55, delay: 0.12 },
  { emoji: '😄', x: 88, delay: 0.06 },
]

interface CelebrateBurstProps {
  event: CelebrateEvent
  onDone: () => void
}

export function CelebrateBurst({ event, onDone }: CelebrateBurstProps) {
  useEffect(() => {
    const id = window.setTimeout(onDone, 2000)
    return () => window.clearTimeout(id)
  }, [event.key, onDone])

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 animate-celebrate-flash bg-amber-200/25" />
      <div className="absolute inset-x-0 top-5 flex justify-center">
        <span className="animate-celebrate-badge rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400 px-4 py-1.5 font-display text-sm font-black text-slate-900 shadow-lg shadow-amber-500/40">
          {event.label}
        </span>
      </div>
      {BITS.map((bit, i) => (
        <span
          key={`${event.key}-${i}`}
          className="absolute bottom-[18%] animate-celebrate-bit text-2xl"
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
