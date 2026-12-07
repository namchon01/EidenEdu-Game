import { useEffect, useRef, useState } from 'react'
import { type Assembly } from '../../hooks/useAssembly'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type { CelebrateEvent } from '../../types/celebrate'
import {
  PART_LABELS,
  type GameMode,
  type PartEvent,
  type PartId,
  type RewardItem,
} from '../../types/game'
import { hasWebGL } from '../../utils/webgl'
import { CelebrateBurst } from '../CelebrateBurst'
import { DockingAnimation } from '../DockingAnimation'
import { RobotSilhouette } from '../RobotSilhouette'
import { TicketRack } from '../TicketRack'
import { RobotCanvas } from './RobotCanvas'

interface RobotStageProps {
  parts: Record<PartId, 0 | 1>
  missionProgress: Record<string, number>
  rewards: RewardItem[]
  mode: GameMode
  assembly: Assembly
  dockEvent: PartEvent | null
  undockEvent: PartEvent | null
  celebrateEvent: CelebrateEvent | null
  /** Yield the WebGL context while the full-screen Hero Action Show owns the GPU. */
  paused?: boolean
  onDockConsumed: () => void
  onUndockConsumed: () => void
  onCelebrateConsumed: () => void
}

export function RobotStage({
  parts,
  missionProgress,
  rewards,
  mode,
  assembly,
  dockEvent,
  undockEvent,
  celebrateEvent,
  paused = false,
  onDockConsumed,
  onUndockConsumed,
  onCelebrateConsumed,
}: RobotStageProps) {
  const [supported] = useState(hasWebGL)
  const reducedMotion = useReducedMotion()
  const cooling = mode === 'cooling'
  const dockedKey = useRef<number | null>(null)
  const undockedKey = useRef<number | null>(null)

  const { flyIn, flyOut, anyDetached } = assembly

  useEffect(() => {
    if (!dockEvent || !supported) return
    if (dockedKey.current !== dockEvent.key) {
      dockedKey.current = dockEvent.key
      flyIn(dockEvent.partId)
    }
    const done = window.setTimeout(onDockConsumed, 1200)
    return () => window.clearTimeout(done)
  }, [dockEvent, supported, flyIn, onDockConsumed])

  useEffect(() => {
    if (!undockEvent || !supported) return
    if (undockedKey.current !== undockEvent.key) {
      undockedKey.current = undockEvent.key
      flyOut(undockEvent.partId)
    }
    const done = window.setTimeout(onUndockConsumed, 1400)
    return () => window.clearTimeout(done)
  }, [undockEvent, supported, flyOut, onUndockConsumed])

  if (!supported) {
    return (
      <div className="relative mx-auto w-full max-w-[420px]">
        <RobotSilhouette
          parts={parts}
          missionProgress={missionProgress}
          mode={mode}
          dockingPart={dockEvent?.partId ?? null}
          celebrateAction={celebrateEvent?.action ?? null}
          rewards={rewards}
        />
        {dockEvent && <DockingAnimation partId={dockEvent.partId} onDone={onDockConsumed} />}
        {celebrateEvent && (
          <CelebrateBurst event={celebrateEvent} onDone={onCelebrateConsumed} />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[420px]">
      {/* Fixed min height avoids a zero-size canvas on mobile browser chrome. */}
      <div className="relative mx-auto aspect-[4/5] min-h-[22rem] max-h-[min(48dvh,28rem)] w-full touch-none overflow-hidden rounded-[1.75rem] border border-sky-100/70 bg-robot-sky shadow-2xl shadow-black/30 sm:max-h-[26rem]">
        {/* 2D underlay: if WebGL flickers, the silhouette still reads as the robot. */}
        <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center opacity-[0.35]">
          <div className="w-[78%]">
            <RobotSilhouette
              parts={parts}
              missionProgress={missionProgress}
              mode={mode}
              dockingPart={null}
              rewards={[]}
            />
          </div>
        </div>

        {!paused && (
          <div className="absolute inset-0 z-10">
            <RobotCanvas
              parts={parts}
              cooling={cooling}
              interactive={anyDetached && !celebrateEvent}
              reducedMotion={reducedMotion}
              assembly={assembly}
              celebrate={celebrateEvent}
            />
          </div>
        )}

        <div className="relative z-20">
          <TicketRack rewards={rewards} />
        </div>

        {celebrateEvent && (
          <CelebrateBurst event={celebrateEvent} onDone={onCelebrateConsumed} />
        )}

        {dockEvent && !celebrateEvent && (
          <div className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center">
            <span className="animate-dock-pulse rounded-full bg-amber-400/95 px-4 py-1.5 font-display text-sm font-black text-slate-900 shadow-lg">
              {PART_LABELS[dockEvent.partId]} 조립!
            </span>
          </div>
        )}

        {undockEvent && !dockEvent && !celebrateEvent && (
          <div className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center">
            <span className="animate-dock-pulse rounded-full bg-slate-900/90 px-4 py-1.5 font-display text-sm font-black text-cyan-100 ring-1 ring-cyan-300/40">
              {PART_LABELS[undockEvent.partId]} 분리…
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
