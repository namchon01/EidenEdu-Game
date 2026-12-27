import { useCallback, useEffect, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { playSfx, unlockAudio } from '../audio/soundEngine'
import { PART_ORDER, type PartId } from '../types/game'

export type PartPhase = 'docked' | 'detached' | 'dragging'

type Vec3 = [number, number, number]

/** Where each part sits on the assembled robot. */
export const PART_ANCHORS: Record<PartId, Vec3> = {
  head: [0, 1.15, 0],
  arms: [0, 0.57, 0],
  body: [0, 0.35, 0],
  legs: [0, -0.35, 0],
  feet: [0, -1.72, 0],
  shield: [-1.02, -0.12, 0.2],
  booster: [0, 0.72, -0.52],
}

/** Resting spot of a part once it pops off, laid out like an exploded diagram. */
const DETACH_OFFSETS: Record<PartId, Vec3> = {
  head: [0, 0.45, 0.3],
  arms: [0, 0.05, 0.35],
  body: [0, 0.12, 0.62],
  legs: [0, -0.1, 0.42],
  feet: [0, 0.02, 0.8],
  shield: [0.15, -0.55, 0.75],
  booster: [0, 0.3, -0.05],
}

/** A part dropped closer than this to its socket clicks back into place. */
const SNAP_RADIUS = 0.62

function initialPhases(): Record<PartId, PartPhase> {
  const phases = {} as Record<PartId, PartPhase>
  for (const id of PART_ORDER) phases[id] = 'docked'
  return phases
}

function initialOffsets(): Record<PartId, Vector3> {
  const offsets = {} as Record<PartId, Vector3>
  for (const id of PART_ORDER) offsets[id] = new Vector3()
  return offsets
}

export interface Assembly {
  phases: Record<PartId, PartPhase>
  /** Live target offsets, mutated during drags so the render loop stays smooth. */
  offsets: React.RefObject<Record<PartId, Vector3>>
  detach: (id: PartId) => void
  dock: (id: PartId) => void
  toggle: (id: PartId) => void
  beginDrag: (id: PartId) => void
  endDrag: (id: PartId) => void
  dockAll: () => void
  explodeAll: () => void
  flyIn: (id: PartId) => void
  flyOut: (id: PartId) => void
  anyDetached: boolean
}

export function useAssembly(): Assembly {
  const [phases, setPhases] = useState<Record<PartId, PartPhase>>(initialPhases)
  const offsets = useRef<Record<PartId, Vector3>>(initialOffsets())
  const timers = useRef(new Map<PartId | 'global', Set<number>>())

  const cancelTimers = useCallback((scope?: PartId | 'global') => {
    if (scope) {
      const bucket = timers.current.get(scope)
      if (!bucket) return
      for (const id of bucket) window.clearTimeout(id)
      bucket.clear()
      return
    }
    for (const bucket of timers.current.values()) {
      for (const id of bucket) window.clearTimeout(id)
      bucket.clear()
    }
  }, [])

  const later = useCallback((scope: PartId | 'global', fn: () => void, ms: number) => {
    let bucket = timers.current.get(scope)
    if (!bucket) {
      bucket = new Set<number>()
      timers.current.set(scope, bucket)
    }
    const id = window.setTimeout(() => {
      bucket?.delete(id)
      fn()
    }, ms)
    bucket.add(id)
  }, [])

  useEffect(() => () => cancelTimers(), [cancelTimers])

  const detach = useCallback(
    (id: PartId) => {
      void unlockAudio()
      cancelTimers(id)
      offsets.current[id].set(...DETACH_OFFSETS[id])
      setPhases((prev) => ({ ...prev, [id]: 'detached' }))
      playSfx('detach')
      later(id, () => playSfx('servo'), 60)
    },
    [cancelTimers, later],
  )

  const dock = useCallback(
    (id: PartId) => {
      void unlockAudio()
      cancelTimers(id)
      offsets.current[id].set(0, 0, 0)
      playSfx('servo')
      later(id, () => playSfx('clank'), 180)
      later(id, () => playSfx('lock'), 300)
      setPhases((prev) => {
        if (prev[id] === 'docked') return prev
        const next = { ...prev, [id]: 'docked' as PartPhase }
        if (PART_ORDER.every((p) => next[p] === 'docked')) {
          later('global', () => playSfx('powerUp'), 420)
        }
        return next
      })
    },
    [cancelTimers, later],
  )

  const toggle = useCallback(
    (id: PartId) => {
      if (phases[id] === 'docked') detach(id)
      else dock(id)
    },
    [phases, detach, dock],
  )

  const beginDrag = useCallback(
    (id: PartId) => {
      void unlockAudio()
      cancelTimers(id)
      playSfx('tap')
      setPhases((prev) => ({ ...prev, [id]: 'dragging' }))
    },
    [cancelTimers],
  )

  const endDrag = useCallback(
    (id: PartId) => {
      if (offsets.current[id].length() < SNAP_RADIUS) {
        dock(id)
        return
      }
      cancelTimers(id)
      setPhases((prev) => ({ ...prev, [id]: 'detached' }))
      playSfx('servo')
    },
    [cancelTimers, dock],
  )

  const dockAll = useCallback(() => {
    void unlockAudio()
    cancelTimers()
    for (const id of PART_ORDER) offsets.current[id].set(0, 0, 0)
    setPhases(initialPhases())
    playSfx('clank')
    later('global', () => playSfx('powerUp'), 260)
  }, [cancelTimers, later])

  const explodeAll = useCallback(() => {
    void unlockAudio()
    cancelTimers()
    const next = {} as Record<PartId, PartPhase>
    for (const id of PART_ORDER) {
      offsets.current[id].set(...DETACH_OFFSETS[id])
      next[id] = 'detached'
    }
    setPhases(next)
    playSfx('detach')
    later('global', () => playSfx('servo'), 90)
  }, [cancelTimers, later])

  /**
   * Mission reward: lock the part on in place.
   * Do NOT fling it off-camera or mark it detached — on phones that made the
   * solid robot (and mirrored halves) leave the hangar frame so it looked gone.
   */
  const flyIn = useCallback(
    (id: PartId) => {
      cancelTimers(id)
      offsets.current[id].set(0, 0, 0)
      setPhases((prev) => ({ ...prev, [id]: 'docked' }))
      playSfx('servo')
      later(id, () => playSfx('clank'), 110)
      later(id, () => playSfx('lock'), 220)
      later(id, () => playSfx('powerUp'), 340)
    },
    [cancelTimers, later],
  )

  /** A deducted stamp: the part is thrown off before fading back to a hologram. */
  const flyOut = useCallback(
    (id: PartId) => {
      cancelTimers(id)
      const [x, y, z] = DETACH_OFFSETS[id]
      offsets.current[id].set(x * 2.2 - 0.6, y * 2.2 + 0.7, z * 2.2 + 0.7)
      setPhases((prev) => ({ ...prev, [id]: 'detached' }))
      playSfx('detach')
      later(id, () => playSfx('servo'), 90)
      later(
        id,
        () => {
          offsets.current[id].set(0, 0, 0)
          setPhases((prev) => ({ ...prev, [id]: 'docked' }))
        },
        720,
      )
    },
    [cancelTimers, later],
  )

  return {
    phases,
    offsets,
    detach,
    dock,
    toggle,
    beginDrag,
    endDrag,
    dockAll,
    explodeAll,
    flyIn,
    flyOut,
    anyDetached: PART_ORDER.some((p) => phases[p] !== 'docked'),
  }
}
