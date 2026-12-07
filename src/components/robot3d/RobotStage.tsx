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
  onDockConsumed,
  onUndockConsumed,
  onCelebrateConsumed,
}: RobotStageProps) {
  const [supported] = useState(hasWebGL)
  const reducedMotion = useReducedMotion()
  const cooling = mode === 'cooling'
  const dockedKey = useRef<number | null>(null)
  const undockedKey = useRef<number | null>(null)
  /** Show celebrate only after the new part has mostly docked, so the robot stays visible. */
  const [liveCelebrate, setLiveCelebrate] = useState<CelebrateEvent | null>(null)

  const { flyIn, flyOut, anyDetached } = assembly

  useEffect(() => {
    if (!dockEvent || !supported) return
    if (dockedKey.current !== dockEvent.key) {
      dockedKey.current = dockEvent.key
      flyIn(dockEvent.partId)
    }
    const done = window.setTimeout(onDockConsumed, 2000)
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

  useEffect(() => {
    if (!celebrateEvent) {
      setLiveCelebrate(null)
      return
    }
    // Wait for fly-in to seat the solid part before dancing, otherwise the hangar looks empty.
    const delay = dockEvent ? 380 : 0
    const id = window.setTimeout(() => setLiveCelebrate(celebrateEvent), delay)
    return () => window.clearTimeout(id)
  }, [celebrateEvent, dockEvent])

  if (!supported) {
    return (
      <div className="relative mx-auto w-full max-w-[420px]">
        <RobotSilhouette
          parts={parts}
          missionProgress={missionProgress}
          mode={mode}
          dockingPart={dockEvent?.partId ?? null}
          celebrateAction={liveCelebrate?.action ?? null}
          rewards={rewards}
        />
        {dockEvent && <DockingAnimation partId={dockEvent.partId} onDone={onDockConsumed} />}
        {liveCelebrate && (
          <CelebrateBurst event={liveCelebrate} onDone={onCelebrateConsumed} />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[420px]">
      <div className="relative mx-auto aspect-[4/5] min-h-[18rem] max-h-[42dvh] w-full touch-none overflow-hidden rounded-[1.75rem] border border-sky-100/70 bg-robot-sky shadow-2xl shadow-black/30 sm:max-h-[26rem]">
        <RobotCanvas
          parts={parts}
          cooling={cooling}
          interactive={anyDetached && !liveCelebrate}
          reducedMotion={reducedMotion}
          assembly={assembly}
          celebrate={liveCelebrate}
        />

        <TicketRack rewards={rewards} />

        {liveCelebrate && (
          <CelebrateBurst event={liveCelebrate} onDone={onCelebrateConsumed} />
        )}

        {dockEvent && !liveCelebrate && (
          <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
            <span className="animate-dock-pulse rounded-full bg-amber-400/95 px-4 py-1.5 font-display text-sm font-black text-slate-900 shadow-lg">
              {PART_LABELS[dockEvent.partId]} 조립!
            </span>
          </div>
        )}

        {undockEvent && !dockEvent && !liveCelebrate && (
          <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
            <span className="animate-dock-pulse rounded-full bg-slate-900/90 px-4 py-1.5 font-display text-sm font-black text-cyan-100 ring-1 ring-cyan-300/40">
              {PART_LABELS[undockEvent.partId]} 분리…
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
