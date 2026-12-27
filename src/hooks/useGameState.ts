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
  CELEBRATE_VOICE_EN,
  pickCelebrateAction,
  type CelebrateEvent,
} from '../types/celebrate'
import { PART_LABELS_EN, type GameState, type PartEvent, type PartId } from '../types/game'
import {
  playCelebrate,
  playDockingSfx,
  playMissionCompleteFanfare,
  stopCelebrate,
} from '../audio/celebrate'
import { playSfx } from '../audio/soundEngine'
import { hasWebGL } from '../utils/webgl'

export type HeroStage = 'idle' | 'action' | 'ceremony'

/** Delay after the 7th part docks so the kid sees it snap on and hears the success fanfare first. */
const HERO_LAUNCH_FANFARE_MS = 2300

export function useGameState() {
  const [state, setState] = useState<GameState>(() => loadState())
  const [dockEvent, setDockEvent] = useState<PartEvent | null>(null)
  const [undockEvent, setUndockEvent] = useState<PartEvent | null>(null)
  const [celebrateEvent, setCelebrateEvent] = useState<CelebrateEvent | null>(null)
  const [heroStage, setHeroStage] = useState<HeroStage>('idle')

  // Actions read from this instead of a setState updater so that firing dock
  // events stays a plain side effect, and rapid taps never lose a stamp.
  const latest = useRef(state)
  const heroLaunchTimer = useRef<number | null>(null)

  const cancelHeroLaunch = useCallback(() => {
    if (heroLaunchTimer.current !== null) {
      window.clearTimeout(heroLaunchTimer.current)
      heroLaunchTimer.current = null
    }
  }, [])

  useEffect(() => () => cancelHeroLaunch(), [cancelHeroLaunch])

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
        cancelHeroLaunch()
        stopCelebrate()
        commit(next)
        setCelebrateEvent(null)

        // 1) Dock the 7th part on camera with mechanical SFX + strong tactile vibration.
        navigator.vibrate?.([50, 40, 80, 40, 140])
        if (docked) {
          setDockEvent(docked)
          if (!hasWebGL()) playDockingSfx()
        }

        // 2) Play the mission-complete success fanfare + English callout, then launch HeroActionShow.
        const partEn = docked ? PART_LABELS_EN[docked.partId] : 'Final part'
        playMissionCompleteFanfare(380, `${partEn} locked on! Mission complete!`)
        heroLaunchTimer.current = window.setTimeout(() => {
          heroLaunchTimer.current = null
          setHeroStage('action')
        }, HERO_LAUNCH_FANFARE_MS)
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
        // Tactile vibration + mechanical docking SFX when the mission's robot part attaches.
        navigator.vibrate?.([45, 35, 80, 40, 140])
        if (docked && !hasWebGL()) playDockingSfx()

        // Let the part lock-in sequence (servo -> clank -> lock -> powerUp) land first,
        // then play the victory chime, move SFX, and English voice line cleanly.
        const partEn = docked ? PART_LABELS_EN[docked.partId] : 'Robot part'
        playCelebrate(
          action,
          docked ? 480 : 0,
          `${partEn} locked on! ${CELEBRATE_VOICE_EN[action]}`,
        )
      } else {
        commit(next)
        if ((next.missionProgress[missionId] ?? 0) > (base.missionProgress[missionId] ?? 0)) {
          playSfx('tap')
        }
      }
      if (docked) setDockEvent(docked)
    },
    [cancelHeroLaunch, commit, current],
  )

  const unstamp = useCallback(
    (missionId: string) => {
      cancelHeroLaunch()
      const base = current()
      const { state: next, undocked } = unstampMission(base, missionId)
      commit(next)
      if (undocked) {
        stopCelebrate()
        setUndockEvent(undocked)
        // In 3D mode, RobotStage triggers assembly.flyOut() which already plays detach + servo.
        if (!hasWebGL()) playSfx('detach')
      } else if ((next.missionProgress[missionId] ?? 0) < (base.missionProgress[missionId] ?? 0)) {
        playSfx('detach')
      }
    },
    [cancelHeroLaunch, commit, current],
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
      if (docked && base.parts[partId] === 0) {
        navigator.vibrate?.([45, 35, 80, 40, 140])
        setDockEvent({ partId, key: Date.now() })
        if (!hasWebGL()) playDockingSfx()
      }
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
    cancelHeroLaunch()
    stopCelebrate()
    commit(resetGame())
    setDockEvent(null)
    setUndockEvent(null)
    setCelebrateEvent(null)
    setHeroStage('idle')
  }, [cancelHeroLaunch, commit])

  const clearMissions = useCallback(() => {
    cancelHeroLaunch()
    stopCelebrate()
    update(resetMissions)
    setDockEvent(null)
    setUndockEvent(null)
    setCelebrateEvent(null)
    setHeroStage('idle')
  }, [cancelHeroLaunch, update])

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
