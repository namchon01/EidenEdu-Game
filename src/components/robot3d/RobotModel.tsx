import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ReactElement } from 'react'
import { MathUtils, type Group } from 'three'
import { PART_ANCHORS, type Assembly } from '../../hooks/useAssembly'
import {
  CELEBRATE_MS,
  type CelebrateAction,
  type CelebrateEvent,
} from '../../types/celebrate'
import { PART_ORDER, type PartId } from '../../types/game'
import { buildSkin, type PartProps } from './materials'
import { PartSlot } from './PartSlot'
import { ArmsPart } from './parts/ArmsPart'
import { BodyPart } from './parts/BodyPart'
import { BoosterPart } from './parts/BoosterPart'
import { FeetPart } from './parts/FeetPart'
import { HeadPart } from './parts/HeadPart'
import { LegsPart } from './parts/LegsPart'
import { ShieldPart } from './parts/ShieldPart'

const PART_COMPONENTS: Record<PartId, (props: PartProps) => ReactElement> = {
  head: HeadPart,
  arms: ArmsPart,
  body: BodyPart,
  legs: LegsPart,
  feet: FeetPart,
  shield: ShieldPart,
  booster: BoosterPart,
}

const SEEDS: Record<PartId, number> = {
  head: 0,
  arms: 1.3,
  body: 2.6,
  legs: 3.9,
  feet: 5.2,
  shield: 0.7,
  booster: 4.5,
}

interface RobotModelProps {
  parts: Record<PartId, 0 | 1>
  cooling: boolean
  interactive: boolean
  reducedMotion: boolean
  assembly: Assembly
  celebrate: CelebrateEvent | null
}

export function RobotModel({
  parts,
  cooling,
  interactive,
  reducedMotion,
  assembly,
  celebrate,
}: RobotModelProps) {
  const root = useRef<Group>(null)
  const solid = useMemo(() => buildSkin(cooling, false), [cooling])
  const hologram = useMemo(() => buildSkin(cooling, true), [cooling])
  const settled = !assembly.anyDetached
  const celebrateUntil = useRef(0)
  const celebrateStarted = useRef(0)
  const celebrateAction = useRef<CelebrateAction | null>(null)
  const wasCelebrating = useRef(false)

  useEffect(() => {
    if (!celebrate) return
    celebrateAction.current = celebrate.action
    celebrateStarted.current = performance.now()
    celebrateUntil.current = celebrateStarted.current + CELEBRATE_MS
    wasCelebrating.current = true
  }, [celebrate])

  useFrame((state, delta) => {
    const g = root.current
    if (!g) return

    if (reducedMotion) {
      g.position.set(0, 0, 0)
      g.rotation.set(0, 0, 0)
      g.scale.setScalar(1)
      return
    }

    const t = state.clock.elapsedTime
    const now = performance.now()
    const celebrating = now < celebrateUntil.current && celebrateAction.current

    if (celebrating) {
      const u = Math.min(1, (now - celebrateStarted.current) / CELEBRATE_MS)
      applyCelebratePose(g, celebrateAction.current!, u)
      wasCelebrating.current = true
      return
    }

    if (wasCelebrating.current) {
      wasCelebrating.current = false
      celebrateAction.current = null
      g.position.set(0, Math.sin(t * 1.1) * 0.03, 0)
      g.rotation.set(0, 0, 0)
      g.scale.setScalar(1)
      return
    }

    const step = 1 - Math.pow(0.05, Math.min(delta, 0.1))
    g.position.x = MathUtils.lerp(g.position.x, 0, step)
    g.position.z = MathUtils.lerp(g.position.z, 0, step)
    g.rotation.x = MathUtils.lerp(g.rotation.x, 0, step)
    g.rotation.z = MathUtils.lerp(g.rotation.z, 0, step)
    g.scale.x = MathUtils.lerp(g.scale.x, 1, step)
    g.scale.y = MathUtils.lerp(g.scale.y, 1, step)
    g.scale.z = MathUtils.lerp(g.scale.z, 1, step)
    g.position.y = MathUtils.lerp(g.position.y, Math.sin(t * 1.1) * 0.03, step)
    g.rotation.y = MathUtils.lerp(g.rotation.y, settled ? Math.sin(t * 0.32) * 0.2 : 0, step)
  })

  return (
    <group ref={root}>
      {PART_ORDER.map((id) => {
        const Part = PART_COMPONENTS[id]
        const earned = parts[id] === 1
        const phase = assembly.phases[id]

        return (
          <PartSlot
            key={id}
            id={id}
            anchor={PART_ANCHORS[id]}
            offset={assembly.offsets.current[id]}
            phase={phase}
            interactive={interactive && earned}
            reducedMotion={reducedMotion}
            seed={SEEDS[id]}
            onTap={assembly.toggle}
            onDragStart={assembly.beginDrag}
            onDragEnd={assembly.endDrag}
          >
            <Part skin={earned ? solid : hologram} spread={phase === 'docked' ? 0 : 1} />
          </PartSlot>
        )
      })}
    </group>
  )
}

/**
 * Distinct kid-friendly moves, hard-clamped so the mesh never leaves the
 * overflow-hidden hangar (max hop ~0.28, max side ~0.12).
 */
function applyCelebratePose(g: Group, action: CelebrateAction, u: number) {
  const ease = Math.sin(u * Math.PI)
  switch (action) {
    case 'jump': {
      const hops = Math.abs(Math.sin(u * Math.PI * 4))
      g.position.set(0, hops * 0.28, 0)
      g.rotation.set(0, u * Math.PI * 0.4, Math.sin(u * Math.PI * 4) * 0.06)
      const squash = 1 - (1 - hops) * 0.06
      g.scale.set(1 / squash, squash, 1 / squash)
      break
    }
    case 'spin': {
      g.position.set(0, 0.08 + ease * 0.1, 0)
      g.rotation.set(0, u * Math.PI * 2, Math.sin(u * Math.PI * 2) * 0.08)
      g.scale.setScalar(1 + ease * 0.06)
      break
    }
    case 'wave': {
      g.position.set(Math.sin(u * Math.PI * 5) * 0.1, 0.06 * ease, 0)
      g.rotation.set(0, Math.sin(u * Math.PI * 2) * 0.55, Math.sin(u * Math.PI * 5) * 0.22)
      g.scale.setScalar(1)
      break
    }
    case 'dance': {
      g.position.set(
        Math.sin(u * Math.PI * 6) * 0.1,
        Math.abs(Math.sin(u * Math.PI * 6)) * 0.16,
        0,
      )
      g.rotation.set(
        Math.sin(u * Math.PI * 3) * 0.08,
        Math.sin(u * Math.PI * 2) * 0.5,
        Math.sin(u * Math.PI * 5) * 0.14,
      )
      g.scale.set(
        1 + Math.sin(u * Math.PI * 8) * 0.04,
        1 - Math.sin(u * Math.PI * 8) * 0.03,
        1,
      )
      break
    }
    case 'boost': {
      const lift = Math.sin(u * Math.PI)
      g.position.set(0, lift * 0.28, -lift * 0.06)
      g.rotation.set(-lift * 0.15, u * Math.PI * 1.25, 0)
      g.scale.set(1 - lift * 0.03, 1 + lift * 0.07, 1 - lift * 0.03)
      break
    }
    case 'wiggle': {
      g.position.set(
        Math.sin(u * Math.PI * 10) * 0.1,
        Math.abs(Math.sin(u * Math.PI * 8)) * 0.08,
        0,
      )
      g.rotation.set(0, Math.sin(u * Math.PI * 3) * 0.2, Math.sin(u * Math.PI * 10) * 0.2)
      g.scale.set(
        1 + Math.sin(u * Math.PI * 10) * 0.04,
        1 - Math.sin(u * Math.PI * 10) * 0.03,
        1,
      )
      break
    }
  }
}
