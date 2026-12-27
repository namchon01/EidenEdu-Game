import { useCallback, useEffect, useRef, useState } from 'react'
import {
  addReward,
  applyCooling,
  clearCooling,
  clearExpiredCooling,
  clearReward,
  forcePart,
  isComplete,
  loadState,
  markHeroCelebrated,
  refreshDailyMissions,
  reserveReward,
  resetGame,
  resetMissions,
  saveState,
  setRobotName,
  stampMission,
  unstampMission,
} from '../storage/gameStore'
import {
  CELEBRATE_LABELS,
  pickCelebrateAction,
  type CelebrateEvent,
} from '../types/celebrate'
import type { GameState, PartEvent, PartId } from '../types/game'
import { playCelebrate, stopCelebrate } from '../audio/celebrate'
import { playSfx } from '../audio/soundEngine'
import { hasWebGL } from '../utils/webgl'

export type HeroStage = 'idle' | 'action' | 'ceremony'

export function useGameState() {
  const [state, setState] = useState<GameState>(() => loadState())
  const [dockEvent, setDockEvent] = useState<PartEvent | null>(null)
  const [undockEvent, setUndockEvent] = useState<PartEvent | null>(null)
  const [celebrateEvent, setCelebrateEvent] = useState<CelebrateEvent | null>(null)
  const [heroStage, setHeroStage] = useState<HeroStage>('idle')

  // Actions read from this instead of a setState updater so that firing dock
  // events stays a plain side effect, and rapid taps never lose a stamp.
  const latest = useRef(state)

  useEffect(() => {
    latest.current = state
    saveState(state)
  }, [state])

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = clearExpiredCooling(refreshDailyMissions(latest.current))
      if (next !== latest.current) {
        latest.current = next
        setState(next)
      }
    }, 30_000)
    return () => clearInterval(id)
  }, [])

  const commit = useCallback((next: GameState) => {
    latest.current = next
    setState(next)
  }, [])

  const current = useCallback(
    () => clearExpiredCooling(refreshDailyMissions(latest.current)),
    [],
  )

  const update = useCallback(
    (fn: (s: GameState) => GameState) => commit(fn(current())),
    [commit, current],
  )

  const stamp = useCallback(
    (missionId: string, opts?: { force?: boolean }) => {
      const base = current()
      const { state: next, docked, completedRobot, missionComplete } = stampMission(
        base,
        missionId,
        opts,
      )
      if (completedRobot) {
        stopCelebrate()
        commit(next)
        setCelebrateEvent(null)
        setDockEvent(null)
        setHeroStage('action')
        return
      }
      if (missionComplete) {
        const action = pickCelebrateAction(Date.now())
        const label = CELEBRATE_LABELS[action]
        commit({
          ...next,
          engineerMessage: `${next.engineerMessage} ${label}`,
        })
        setCelebrateEvent({ action, key: Date.now(), label })
        // In 3D mode, let the part lock-in sequence (servo -> clank -> lock -> powerUp)
        // land first so the celebration SFX and Korean voice follow cleanly instead of clashing.
        playCelebrate(action, docked && hasWebGL() ? 480 : 0, `${next.engineerMessage} ${label}`)
        navigator.vibrate?.([40, 40, 60, 40, 120])
      } else {
        commit(next)
        if ((next.missionProgress[missionId] ?? 0) > (base.missionProgress[missionId] ?? 0)) {
          playSfx('tap')
        }
      }
      if (docked) setDockEvent(docked)
    },
    [commit, current],
  )

  const unstamp = useCallback(
    (missionId: string) => {
      const base = current()
      const { state: next, undocked } = unstampMission(base, missionId)
      commit(next)
      if (undocked) {
        setUndockEvent(undocked)
        // In 3D mode, RobotStage triggers assembly.flyOut() which already plays detach + servo.
        if (!hasWebGL()) playSfx('detach')
      } else if ((next.missionProgress[missionId] ?? 0) < (base.missionProgress[missionId] ?? 0)) {
        playSfx('detach')
      }
    },
    [commit, current],
  )

  const startCooling = useCallback(
    (hours?: number) => update((s) => applyCooling(s, hours)),
    [update],
  )

  const endCooling = useCallback(() => update(clearCooling), [update])

  const setPart = useCallback(
    (partId: PartId, docked: boolean) => {
      const base = current()
      const next = forcePart(base, partId, docked)
      commit(next)
      if (docked && base.parts[partId] === 0) setDockEvent({ partId, key: Date.now() })
      if (!docked && base.parts[partId] === 1) setUndockEvent({ partId, key: Date.now() })
      if (isComplete(next) && !next.heroCelebrated) setHeroStage('action')
    },
    [commit, current],
  )

  const buyReward = useCallback((id: string) => update((s) => reserveReward(s, id)), [update])

  const removeReward = useCallback((id: string) => update((s) => clearReward(s, id)), [update])

  const createReward = useCallback(
    (label: string) => update((s) => addReward(s, label)),
    [update],
  )

  const rename = useCallback((name: string) => update((s) => setRobotName(s, name)), [update])

  const advanceHeroToCeremony = useCallback(() => {
    setHeroStage((stage) => (stage === 'action' ? 'ceremony' : stage))
  }, [])

  const finishHero = useCallback(() => {
    update(markHeroCelebrated)
    setHeroStage('idle')
  }, [update])

  const hardReset = useCallback(() => {
    stopCelebrate()
    commit(resetGame())
    setDockEvent(null)
    setUndockEvent(null)
    setCelebrateEvent(null)
    setHeroStage('idle')
  }, [commit])

  const clearMissions = useCallback(() => {
    stopCelebrate()
    update(resetMissions)
    setDockEvent(null)
    setUndockEvent(null)
    setCelebrateEvent(null)
    setHeroStage('idle')
  }, [update])

  const setDailyLimit = useCallback(
    (n: number) => update((s) => ({ ...s, dailyMissionLimit: Math.max(1, Math.min(7, n)) })),
    [update],
  )

  const setPin = useCallback(
    (pin: string) => update((s) => ({ ...s, parentPin: pin })),
    [update],
  )

  const setSound = useCallback(
    (on: boolean) => update((s) => ({ ...s, soundOn: on })),
    [update],
  )

  const clearDock = useCallback(() => setDockEvent(null), [])
  const clearUndock = useCallback(() => setUndockEvent(null), [])
  const clearCelebrate = useCallback(() => setCelebrateEvent(null), [])

  return {
    state,
    dockEvent,
    undockEvent,
    celebrateEvent,
    heroStage,
    stamp,
    unstamp,
    startCooling,
    endCooling,
    setPart,
    buyReward,
    removeReward,
    createReward,
    rename,
    advanceHeroToCeremony,
    finishHero,
    hardReset,
    clearMissions,
    setDailyLimit,
    setPin,
    setSound,
    clearDock,
    clearUndock,
    clearCelebrate,
  }
}
