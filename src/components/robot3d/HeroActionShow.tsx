import { Canvas, useFrame, useStore, useThree } from '@react-three/fiber'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { DoubleSide, type Group, type Mesh, type PerspectiveCamera } from 'three'
import { playHeroActionShow } from '../../audio/celebrate'
import { unlockAudio } from '../../audio/soundEngine'
import { englishRobotName, speakEnglish, stopSpeech } from '../../audio/voice'
import { PART_ANCHORS } from '../../hooks/useAssembly'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type { GameMode, PartId } from '../../types/game'
import { hasWebGL } from '../../utils/webgl'
import { RobotSilhouette } from '../RobotSilhouette'
import { buildSkin } from './materials'
import { Arm } from './parts/ArmsPart'
import { BodyPart } from './parts/BodyPart'
import { BoosterMount, Wing } from './parts/BoosterPart'
import { Foot } from './parts/FeetPart'
import { HeadPart } from './parts/HeadPart'
import { Leg } from './parts/LegsPart'
import { ShieldPart } from './parts/ShieldPart'

export const HERO_ACTION_DURATION_MS = 14000

const FLOOR_Y = -1.98
const FOOT_OFFSET_Y = PART_ANCHORS.feet[1] - PART_ANCHORS.legs[1]
// Position of ShieldPart relative to leftArmRef ([-0.74, 0.57, 0]) so the shield
// physically follows the left forearm through every jump, spin, dance, and launch pose.
const SHIELD_IN_LEFT_ARM: [number, number, number] = [
  PART_ANCHORS.shield[0] - -0.74,
  PART_ANCHORS.shield[1] - PART_ANCHORS.arms[1],
  PART_ANCHORS.shield[2],
]

type HeroStageId = 'jump' | 'spin' | 'dance' | 'boost'

interface HeroStageCue {
  id: HeroStageId
  startMs: number
  untilMs: number
  shortLabel: string
  badge: string
  subtitle: string
  voiceEn: string
}

const HERO_STAGE_CUES: HeroStageCue[] = [
  {
    id: 'jump',
    startMs: 0,
    untilMs: 3200,
    shortLabel: '점프',
    badge: '⚡ 파워 업! 폴짝 점프!',
    subtitle: '완성된 로봇이 힘차게 뛰어올라요!',
    voiceEn: 'Power up! Super jump! Jump high to the sky!',
  },
  {
    id: 'spin',
    startMs: 3200,
    untilMs: 6400,
    shortLabel: '스핀',
    badge: '🌀 빙글빙글 히어로 스핀!',
    subtitle: '멋진 갑옷과 날개를 뽐내요!',
    voiceEn: 'Hero spin! Spin around and show off your cool armor and wings!',
  },
  {
    id: 'dance',
    startMs: 6400,
    untilMs: 10200,
    shortLabel: '댄스',
    badge: '🎉 신나는 승리 댄스!',
    subtitle: '팔다리를 흔들며 신나게 춤을 춰요!',
    voiceEn: 'Victory dance! Move your arms and legs and dance to the beat!',
  },
  {
    id: 'boost',
    startMs: 10200,
    untilMs: HERO_ACTION_DURATION_MS,
    shortLabel: '출동',
    badge: '🚀 로켓 부스터 출동!',
    subtitle: '부스터 점화! 히어로 출동식이 시작돼요!',
    voiceEn: 'Rocket booster launch! Three, two, one, blast off!',
  },
]

const CONFETTI = [
  { emoji: '⭐', x: 8, delay: 0 },
  { emoji: '🎉', x: 20, delay: 0.35 },
  { emoji: '✨', x: 34, delay: 0.15 },
  { emoji: '🚀', x: 48, delay: 0.6 },
  { emoji: '💛', x: 62, delay: 0.25 },
  { emoji: '🌟', x: 76, delay: 0.5 },
  { emoji: '🎈', x: 88, delay: 0.1 },
  { emoji: '🤖', x: 16, delay: 1.1 },
  { emoji: '💥', x: 42, delay: 1.4 },
  { emoji: '🎊', x: 68, delay: 1.2 },
  { emoji: '⭐', x: 84, delay: 1.6 },
  { emoji: '✨', x: 28, delay: 2.1 },
]

/** Translucent inner+outer cone flame mounted beneath foot and backpack thrusters. */
function FlamePlume({ outerColor, innerColor }: { outerColor: string; innerColor: string }) {
  return (
    <group>
      <mesh position={[0, -0.34, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.16, 0.72, 16]} />
        <meshBasicMaterial color={outerColor} transparent opacity={0.88} />
      </mesh>
      <mesh position={[0, -0.24, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.09, 0.46, 14]} />
        <meshBasicMaterial color={innerColor} transparent opacity={0.96} />
      </mesh>
    </group>
  )
}

/** Frames the whole 7-part robot cleanly across any phone portrait or tablet aspect ratio. */
function ResponsiveHeroCamera() {
  const store = useStore()
  const width = useThree((s) => s.size.width)
  const height = useThree((s) => s.size.height)

  useEffect(() => {
    const cam = store.getState().camera as PerspectiveCamera
    const aspect = width / Math.max(height, 1)
    const vFovDeg = aspect < 0.65 ? 36 : 34
    cam.fov = vFovDeg
    const tanHalfV = Math.tan(((vFovDeg * Math.PI) / 180) / 2)
    // Reserve space above/below for the full-screen HUD while keeping wide arms + shield inside frame.
    const neededHeight = aspect < 0.65 ? 6.8 : 5.9
    const neededWidth = 4.1
    const distForH = neededHeight / (2 * tanHalfV)
    const distForW = neededWidth / (2 * tanHalfV * Math.max(aspect, 0.36))
    const dist = Math.max(distForH, distForW)
    cam.position.set(0, 0.15, dist)
    cam.lookAt(0, 0.05, 0)
    cam.updateProjectionMatrix()
  }, [store, width, height])

  return null
}

interface ChoreographyProps {
  cooling: boolean
  reducedMotion: boolean
  stageId: HeroStageId
  stageDurationMs: number
  stageStartedAtRef: RefObject<number>
  onFirstFrame: () => void
}

function HeroRobotChoreography({
  cooling,
  reducedMotion,
  stageId,
  stageDurationMs,
  stageStartedAtRef,
  onFirstFrame,
}: ChoreographyProps) {
  const skin = useMemo(() => buildSkin(cooling, false), [cooling])
  const rootRef = useRef<Group>(null)
  const headRef = useRef<Group>(null)
  const bodyRef = useRef<Group>(null)
  const leftArmRef = useRef<Group>(null)
  const rightArmRef = useRef<Group>(null)
  const leftLegRef = useRef<Group>(null)
  const rightLegRef = useRef<Group>(null)
  const boosterRef = useRef<Group>(null)
  const leftWingRef = useRef<Group>(null)
  const rightWingRef = useRef<Group>(null)
  const leftFootFlameRef = useRef<Group>(null)
  const rightFootFlameRef = useRef<Group>(null)
  const packFlameRef = useRef<Group>(null)
  const ringRef = useRef<Mesh>(null)
  const pulseRingRef = useRef<Mesh>(null)
  const signaled = useRef(false)
  const clockSec = useRef(0)

  useFrame((_, delta) => {
    const g = rootRef.current
    if (!g) return

    if (!signaled.current) {
      signaled.current = true
      onFirstFrame()
    }

    const dt = Math.min(delta, 0.1)
    clockSec.current += dt
    const t = clockSec.current

    // Drive the active 3D motion directly from the HUD's active stage and its exact start time,
    // so the robot pose can NEVER drift out of sync with the displayed stage message.
    const startedAt = stageStartedAtRef.current
    const elapsedInStageMs = startedAt > 0 ? Math.max(0, performance.now() - startedAt) : 0
    const u = Math.min(1, elapsedInStageMs / Math.max(1, stageDurationMs))

    const head = headRef.current
    const body = bodyRef.current
    const leftArm = leftArmRef.current
    const rightArm = rightArmRef.current
    const leftLeg = leftLegRef.current
    const rightLeg = rightLegRef.current
    const booster = boosterRef.current
    const leftWing = leftWingRef.current
    const rightWing = rightWingRef.current
    const ring = ringRef.current
    const pulseRing = pulseRingRef.current

    // Reset per-frame articulated transforms before applying the active stage pose.
    g.position.set(0, 0, 0)
    g.rotation.set(0, 0, 0)
    g.scale.setScalar(1)
    if (head) head.rotation.set(0, 0, 0)
    if (body) body.rotation.set(0, 0, 0)
    if (leftArm) leftArm.rotation.set(0, 0, 0)
    if (rightArm) rightArm.rotation.set(0, 0, 0)
    if (leftLeg) leftLeg.rotation.set(0, 0, 0)
    if (rightLeg) rightLeg.rotation.set(0, 0, 0)
    if (booster) booster.scale.setScalar(1)
    if (leftWing) leftWing.rotation.set(0, 0, 0)
    if (rightWing) rightWing.rotation.set(0, 0, 0)

    let flameLevel = 0
    let ringSpeed = 1.8

    if (stageId === 'jump') {
      // Stage 1: Power-up crouch -> 3 athletic parabolic star-jumps with overhead arms & landing squash!
      if (u < 0.14) {
        const charge = Math.sin((u / 0.14) * Math.PI)
        g.position.set(0, -charge * 0.24, 0)
        g.rotation.set(charge * 0.16, 0, 0)
        g.scale.set(1 + charge * 0.1, 1 - charge * 0.13, 1 + charge * 0.1)
        if (leftArm) leftArm.rotation.set(charge * 0.65, 0, -charge * 0.2)
        if (rightArm) rightArm.rotation.set(charge * 0.65, 0, charge * 0.2)
        if (leftLeg) leftLeg.rotation.set(-charge * 0.18, 0, -charge * 0.08)
        if (rightLeg) rightLeg.rotation.set(-charge * 0.18, 0, charge * 0.08)
      } else {
        const ju = (u - 0.14) / 0.86
        const jumpIdx = Math.min(2, Math.floor(ju * 3))
        const local = (ju * 3) % 1
        const inAir = local > 0.12 && local < 0.88
        const airU = inAir ? (local - 0.12) / 0.76 : 0
        const hop = inAir ? Math.sin(airU * Math.PI) : 0
        const heightBoost = 0.72 + jumpIdx * 0.12
        const landSquash = inAir
          ? 0
          : Math.sin((local <= 0.12 ? local / 0.12 : (1 - local) / 0.12) * Math.PI)
        const dir = jumpIdx % 2 === 0 ? 1 : -1

        g.position.set(0, hop * heightBoost - landSquash * 0.16, 0)
        g.rotation.set(-hop * 0.12 + landSquash * 0.09, dir * hop * 0.2, dir * hop * 0.06)
        const stretchY = 1 + hop * 0.1 - landSquash * 0.13
        const invXZ = 1 / Math.sqrt(stretchY)
        g.scale.set(invXZ, stretchY, invXZ)

        // Arms pump straight overhead into a happy V-cheer; legs open into a star-jump!
        if (leftArm) leftArm.rotation.set(-hop * 2.55 + landSquash * 0.35, 0, -hop * 0.28)
        if (rightArm) rightArm.rotation.set(-hop * 2.55 + landSquash * 0.35, 0, hop * 0.28)
        if (leftLeg) leftLeg.rotation.set(-hop * 0.3, 0, -hop * 0.28)
        if (rightLeg) rightLeg.rotation.set(-hop * 0.3, 0, hop * 0.28)
        if (leftWing) leftWing.rotation.set(0, hop * 0.38, -hop * 0.26)
        if (rightWing) rightWing.rotation.set(0, -hop * 0.38, hop * 0.26)
        if (head) head.rotation.set(-hop * 0.24, 0, dir * hop * 0.14)
      }
    } else if (stageId === 'spin') {
      // Stage 2: Dazzling 3x 360° superhero spin showing off armor & wide wings -> hero landing pose!
      ringSpeed = 4.0

      if (u < 0.78) {
        const su = u / 0.78
        const ease = su * su * (3 - 2 * su)
        const lift = Math.sin(su * Math.PI)
        g.position.set(0, 0.12 + lift * 0.44, 0)
        g.rotation.set(0, ease * Math.PI * 6, Math.sin(su * Math.PI * 2) * 0.14)
        g.scale.setScalar(1 + lift * 0.07)

        // Wide horizontal superhero spin silhouette.
        if (leftArm) leftArm.rotation.set(-0.2 * lift, 0, -1.35 * lift)
        if (rightArm) rightArm.rotation.set(-0.2 * lift, 0, 1.35 * lift)
        if (leftLeg) leftLeg.rotation.set(0.28 * lift, 0, -0.14 * lift)
        if (rightLeg) rightLeg.rotation.set(-0.22 * lift, 0, 0.14 * lift)
        if (booster) booster.scale.setScalar(1 + lift * 0.2)
        if (leftWing) leftWing.rotation.set(0, 0.55 * lift, -0.3 * lift)
        if (rightWing) rightWing.rotation.set(0, -0.55 * lift, 0.3 * lift)
        if (head) head.rotation.set(-0.08 * lift, Math.sin(su * Math.PI * 2) * 0.2, 0)
      } else {
        // Proud front-facing hero pose: right arm raised salute, left arm guards shield forward!
        const pu = (u - 0.78) / 0.22
        const snap = Math.sin(Math.min(1, pu * 1.4) * (Math.PI / 2))
        ringSpeed = 2.0
        g.position.set(0, (1 - snap) * 0.12, snap * 0.16)
        g.rotation.set(-0.05 * snap, -0.18 * snap, 0)
        g.scale.setScalar(1 + snap * 0.05)

        if (rightArm) rightArm.rotation.set(-1.9 * snap, 0, 0.38 * snap)
        if (leftArm) leftArm.rotation.set(-1.05 * snap, 0.3 * snap, -0.15 * snap)
        if (leftLeg) leftLeg.rotation.set(-0.12 * snap, 0, -0.16 * snap)
        if (rightLeg) rightLeg.rotation.set(0.12 * snap, 0, 0.16 * snap)
        if (leftWing) leftWing.rotation.set(0, 0.38 * snap, -0.2 * snap)
        if (rightWing) rightWing.rotation.set(0, -0.38 * snap, 0.2 * snap)
      }
    } else if (stageId === 'dance') {
      // Stage 3: Two-part rhythmic victory dance:
      //   Part A (0–52%): Side-to-side disco arm punch & marching steps
      //   Part B (52–86%): Overhead double-arm wave & playful foot shimmy
      //   Finale (86–100%): Double-arm victory cheer freeze!
      ringSpeed = 2.8

      if (u < 0.52) {
        const du = u / 0.52
        const beat = du * Math.PI * 4
        const sway = Math.sin(beat)
        const bounce = Math.abs(Math.sin(beat))

        g.position.set(sway * 0.38, bounce * 0.26, 0)
        g.rotation.set(Math.sin(beat * 0.5) * 0.08, sway * 0.45, sway * 0.16)
        g.scale.set(1 + Math.sin(beat * 2) * 0.05, 1 - Math.sin(beat * 2) * 0.04, 1)
        if (body) body.rotation.set(0, sway * 0.22, sway * 0.1)

        // Exaggerated alternating disco punches (left high up / right down -> swap!).
        const leftUp = 1.05 + sway * 1.35
        const rightUp = 1.05 - sway * 1.35
        if (leftArm) leftArm.rotation.set(-leftUp, 0, -0.25 - Math.max(0, sway) * 0.4)
        if (rightArm) rightArm.rotation.set(-rightUp, 0, 0.25 + Math.max(0, -sway) * 0.4)

        // Opposite leg kicks forward in an unmistakable dance march.
        const leftStep = Math.max(0, -sway)
        const rightStep = Math.max(0, sway)
        if (leftLeg) leftLeg.rotation.set(-leftStep * 0.72, 0, -0.08 - leftStep * 0.1)
        if (rightLeg) rightLeg.rotation.set(-rightStep * 0.72, 0, 0.08 + rightStep * 0.1)

        if (head) head.rotation.set(bounce * 0.16, sway * 0.36, sway * 0.22)
        if (leftWing) leftWing.rotation.set(0, 0.18 + bounce * 0.34, -bounce * 0.24)
        if (rightWing) rightWing.rotation.set(0, -(0.18 + bounce * 0.34), bounce * 0.24)
      } else if (u < 0.86) {
        const wu = (u - 0.52) / 0.34
        const wave = Math.sin(wu * Math.PI * 6)
        const bounce = Math.abs(Math.sin(wu * Math.PI * 6))

        g.position.set(wave * 0.24, bounce * 0.22, 0)
        g.rotation.set(-0.06, wave * 0.26, wave * 0.18)
        g.scale.set(1 + bounce * 0.04, 1 - bounce * 0.03, 1)

        // Both arms high overhead waving left-right together!
        if (leftArm) leftArm.rotation.set(-2.45, 0, -0.25 + wave * 0.48)
        if (rightArm) rightArm.rotation.set(-2.45, 0, 0.25 + wave * 0.48)
        if (leftLeg) leftLeg.rotation.set(-Math.max(0, wave) * 0.48, 0, -0.14)
        if (rightLeg) rightLeg.rotation.set(-Math.max(0, -wave) * 0.48, 0, 0.14)
        if (head) head.rotation.set(-0.12, wave * 0.28, wave * 0.24)
        if (leftWing) leftWing.rotation.set(0, 0.34 + bounce * 0.25, -0.25)
        if (rightWing) rightWing.rotation.set(0, -(0.34 + bounce * 0.25), 0.25)
      } else {
        const fu = (u - 0.86) / 0.14
        const pop = Math.sin(Math.min(1, fu * 1.5) * (Math.PI / 2))
        g.position.set(0, pop * 0.22, 0)
        g.rotation.set(-0.08 * pop, 0, 0)
        g.scale.setScalar(1 + pop * 0.06)
        if (leftArm) leftArm.rotation.set(-2.45, 0, -0.4 * pop)
        if (rightArm) rightArm.rotation.set(-2.45, 0, 0.4 * pop)
        if (leftLeg) leftLeg.rotation.set(0, 0, -0.16 * pop)
        if (rightLeg) rightLeg.rotation.set(0, 0, 0.16 * pop)
        if (leftWing) leftWing.rotation.set(0, 0.44 * pop, -0.24 * pop)
        if (rightWing) rightWing.rotation.set(0, -0.44 * pop, 0.24 * pop)
      }
    } else {
      // Stage 4 ('boost'): Countdown ignition crouch -> blazing rocket hover -> skyward blast-off!
      ringSpeed = 5.2
      const rumbleScale = reducedMotion ? 0 : 1

      if (u < 0.3) {
        // Phase A: "3, 2, 1..." launch-pad crouch & thruster ignition!
        const c = u / 0.3
        const easeC = Math.sin(c * (Math.PI / 2))
        const rumble = Math.sin(u * 105) * 0.03 * c * rumbleScale
        g.position.set(rumble, -0.28 * easeC, 0)
        g.rotation.set(0.18 * easeC, 0, 0)
        g.scale.set(1 + easeC * 0.08, 1 - easeC * 0.1, 1 + easeC * 0.08)
        if (leftArm) leftArm.rotation.set(-0.7 * easeC, 0.2 * easeC, -0.22 * easeC)
        if (rightArm) rightArm.rotation.set(0.55 * easeC, 0, 0.26 * easeC)
        if (leftLeg) leftLeg.rotation.set(-0.22 * easeC, 0, -0.12 * easeC)
        if (rightLeg) rightLeg.rotation.set(-0.22 * easeC, 0, 0.12 * easeC)
        if (leftWing) leftWing.rotation.set(0, 0.42 * easeC, -0.22 * easeC)
        if (rightWing) rightWing.rotation.set(0, -0.42 * easeC, 0.22 * easeC)
        flameLevel = 0.3 + c * 0.85
      } else {
        // Phase B & C: "...Blast off!" heroic flight hover in-frame -> clean upward launch lift!
        const fu = (u - 0.3) / 0.7
        const hoverLift = Math.sin(Math.min(1, fu * 1.45) * (Math.PI / 2))
        const surge = fu > 0.78 ? Math.pow((fu - 0.78) / 0.22, 2.0) : 0
        const rumble = Math.sin(u * 85) * 0.028 * (1 - surge * 0.4) * rumbleScale
        const bob = Math.sin(fu * Math.PI * 5) * 0.06 * (1 - surge)

        // Keep the hovering robot centered below the top HUD, then lift briskly at the finale.
        g.position.set(rumble, -0.28 + hoverLift * 0.82 + bob + surge * 1.25, hoverLift * 0.18)
        g.rotation.set(-0.22 * hoverLift - surge * 0.08, Math.sin(fu * Math.PI) * 0.16, 0)
        g.scale.set(1 - hoverLift * 0.02, 1 + hoverLift * 0.08 + surge * 0.08, 1 - hoverLift * 0.02)

        // Classic superhero flight pose: right fist skyward, left arm shielding forward!
        if (rightArm) rightArm.rotation.set(-2.55 * hoverLift, 0, 0.18 * hoverLift)
        if (leftArm) leftArm.rotation.set(-0.95 * hoverLift, 0.25 * hoverLift, -0.22 * hoverLift)
        if (leftLeg) leftLeg.rotation.set(0.24 * hoverLift, 0, -0.08 * hoverLift)
        if (rightLeg) rightLeg.rotation.set(0.36 * hoverLift, 0, 0.08 * hoverLift)
        if (head) head.rotation.set(-0.22 * hoverLift, 0, 0)
        if (booster) {
          booster.scale.setScalar(1 + hoverLift * 0.22 + Math.sin(u * 55) * 0.05)
        }
        if (leftWing) leftWing.rotation.set(0, 0.6 * hoverLift, -0.28 * hoverLift)
        if (rightWing) rightWing.rotation.set(0, -0.6 * hoverLift, 0.28 * hoverLift)
        flameLevel = 1.05 + Math.sin(u * 90) * 0.22 + surge * 0.55
      }
    }

    // Update flickering 3D thruster flames (exclusive to Stage 4 Rocket Booster Launch).
    const flameVisible = flameLevel > 0.04
    for (const ref of [leftFootFlameRef, rightFootFlameRef, packFlameRef]) {
      const f = ref.current
      if (!f) continue
      f.visible = flameVisible
      if (flameVisible) {
        const flicker = 0.88 + Math.sin(t * 58) * 0.14
        f.scale.set(
          0.7 + flameLevel * 0.35,
          flameLevel * flicker,
          0.7 + flameLevel * 0.35,
        )
      }
    }

    if (ring) {
      ring.rotation.z += dt * ringSpeed
    }
    if (pulseRing) {
      const p = (t * (ringSpeed * 0.65)) % 1
      const s = 0.75 + p * 1.45
      pulseRing.scale.set(s, s, 1)
      const mat = pulseRing.material as { opacity?: number }
      if (typeof mat.opacity === 'number') {
        mat.opacity = (1 - p) * 0.78
      }
    }
  })

  const ringColor = cooling ? '#38bdf8' : '#fbbf24'
  const accentRing = cooling ? '#7dd3fc' : '#2dd4bf'
  const flameOuter = cooling ? '#38bdf8' : '#f97316'
  const flameInner = cooling ? '#e0f2fe' : '#fef08a'

  // Slight +X offset visually centers the robot+left-shield silhouette on portrait screens.
  return (
    <group position={[0.12, -0.05, 0]}>
      <group ref={rootRef}>
        <group ref={headRef} position={PART_ANCHORS.head}>
          <HeadPart skin={skin} spread={0} />
        </group>

        {/* Left arm carries ShieldPart as a child so the shield moves naturally with the arm! */}
        <group ref={leftArmRef} position={[-0.74, PART_ANCHORS.arms[1], 0]}>
          <Arm skin={skin} side={-1} />
          <group position={SHIELD_IN_LEFT_ARM}>
            <ShieldPart skin={skin} spread={0} />
          </group>
        </group>
        <group ref={rightArmRef} position={[0.74, PART_ANCHORS.arms[1], 0]}>
          <Arm skin={skin} side={1} />
        </group>

        <group ref={bodyRef} position={PART_ANCHORS.body}>
          <BodyPart skin={skin} spread={0} />
        </group>

        {/* Independent left/right legs with attached feet + foot thruster flames */}
        <group ref={leftLegRef} position={[-0.27, PART_ANCHORS.legs[1], 0]}>
          <Leg skin={skin} side={-1} />
          <group position={[0, FOOT_OFFSET_Y, 0]}>
            <Foot skin={skin} />
            <group ref={leftFootFlameRef} position={[0, -0.22, 0.02]} visible={false}>
              <FlamePlume outerColor={flameOuter} innerColor={flameInner} />
            </group>
          </group>
        </group>
        <group ref={rightLegRef} position={[0.27, PART_ANCHORS.legs[1], 0]}>
          <Leg skin={skin} side={1} />
          <group position={[0, FOOT_OFFSET_Y, 0]}>
            <Foot skin={skin} />
            <group ref={rightFootFlameRef} position={[0, -0.22, 0.02]} visible={false}>
              <FlamePlume outerColor={flameOuter} innerColor={flameInner} />
            </group>
          </group>
        </group>

        {/* Articulated wing booster pack + twin exhaust flames */}
        <group ref={boosterRef} position={PART_ANCHORS.booster}>
          <BoosterMount skin={skin} />
          <group ref={leftWingRef} position={[-0.3, 0, 0]}>
            <Wing skin={skin} side={-1} />
          </group>
          <group ref={rightWingRef} position={[0.3, 0, 0]}>
            <Wing skin={skin} side={1} />
          </group>
          <group ref={packFlameRef} position={[0, -0.32, 0.02]} visible={false}>
            <group position={[-0.18, 0, 0]} scale={[0.8, 1.15, 0.8]}>
              <FlamePlume outerColor={flameOuter} innerColor={flameInner} />
            </group>
            <group position={[0.18, 0, 0]} scale={[0.8, 1.15, 0.8]}>
              <FlamePlume outerColor={flameOuter} innerColor={flameInner} />
            </group>
          </group>
        </group>
      </group>

      {/* Lightweight launch pad + animated energy rings (fast on mobile & software WebGL) */}
      <mesh position={[-0.12, FLOOR_Y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[2.35, 48]} />
        <meshStandardMaterial color="#0b1620" metalness={0.72} roughness={0.32} />
      </mesh>
      <mesh position={[-0.12, FLOOR_Y + 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.05, 32]} />
        <meshBasicMaterial color="#020617" transparent opacity={0.45} />
      </mesh>
      <mesh ref={ringRef} position={[-0.12, FLOOR_Y + 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.45, 1.72, 48]} />
        <meshStandardMaterial
          color={ringColor}
          emissive={ringColor}
          emissiveIntensity={1.8}
          side={DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={pulseRingRef} position={[-0.12, FLOOR_Y + 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.15, 1.32, 36]} />
        <meshBasicMaterial color={accentRing} transparent opacity={0.65} side={DoubleSide} />
      </mesh>
    </group>
  )
}

interface HeroActionShowProps {
  robotName: string
  parts: Record<PartId, 0 | 1>
  missionProgress: Record<string, number>
  mode: GameMode
  onComplete: () => void
}

const TOTAL_SECONDS = Math.round(HERO_ACTION_DURATION_MS / 1000)

export function HeroActionShow({
  robotName,
  parts,
  missionProgress,
  mode,
  onComplete,
}: HeroActionShowProps) {
  const [supported] = useState(hasWebGL)
  const [contextLost, setContextLost] = useState(false)
  const reducedMotion = useReducedMotion()
  const use3d = supported && !contextLost
  const [ready, setReady] = useState(!use3d)
  const [stageIndex, setStageIndex] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(TOTAL_SECONDS)
  const stageStartedAtRef = useRef(0)
  const cooling = mode === 'cooling'

  const handleFirstFrame = useCallback(() => {
    stageStartedAtRef.current = performance.now()
    setReady(true)
  }, [])

  // Safety fallback if WebGL context never produces a frame on an older mobile GPU.
  useEffect(() => {
    if (ready) return
    const id = window.setTimeout(() => {
      setContextLost(true)
      stageStartedAtRef.current = performance.now()
      setReady(true)
    }, 3500)
    return () => window.clearTimeout(id)
  }, [ready])

  // Arm Web Audio + SpeechSynthesis right away inside the user's tap session for mobile Safari.
  useEffect(() => {
    void unlockAudio()
  }, [])

  // Run the full staged show timeline, countdown, and SFX once the robot is visible on screen.
  useEffect(() => {
    if (!ready) return

    stageStartedAtRef.current = performance.now()
    const stopAudio = playHeroActionShow()
    navigator.vibrate?.([50, 40, 50, 40, 120])

    const stageTimers = HERO_STAGE_CUES.slice(1).map((cue, idx) =>
      window.setTimeout(() => {
        stageStartedAtRef.current = performance.now()
        setStageIndex(idx + 1)
      }, cue.startMs),
    )

    const countdownTimers = Array.from({ length: TOTAL_SECONDS - 1 }, (_, idx) => {
      const sec = TOTAL_SECONDS - 1 - idx
      return window.setTimeout(() => setSecondsLeft(sec), (idx + 1) * 1000)
    })

    const finishTimer = window.setTimeout(onComplete, HERO_ACTION_DURATION_MS)

    return () => {
      stopAudio()
      stopSpeech()
      for (const id of stageTimers) window.clearTimeout(id)
      for (const id of countdownTimers) window.clearTimeout(id)
      window.clearTimeout(finishTimer)
    }
  }, [ready, onComplete])

  // Speak each stage's English action message right as that stage activates.
  useEffect(() => {
    if (!ready) return
    const activeCue = HERO_STAGE_CUES[stageIndex]
    if (!activeCue) return
    const text =
      stageIndex === 0
        ? `${englishRobotName(robotName)} is ready! ${activeCue.voiceEn}`
        : activeCue.voiceEn
    speakEnglish(text)
  }, [ready, stageIndex, robotName])

  const cue = HERO_STAGE_CUES[stageIndex] ?? HERO_STAGE_CUES[HERO_STAGE_CUES.length - 1]!
  const stageDurationMs = cue.untilMs - cue.startMs
  const rim = cooling ? '#38bdf8' : '#fbbf24'

  return (
    <div
      className="fixed inset-0 z-[60] flex h-dvh w-full flex-col justify-between overflow-hidden bg-hero-stage text-amber-50 select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${robotName} 완성 축하 액션`}
    >
      {/* Ambient spotlight glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 55% at 50% 45%, rgba(251, 191, 36, 0.24), transparent 68%), radial-gradient(ellipse 85% 45% at 50% 100%, rgba(45, 212, 191, 0.25), transparent 65%)',
        }}
        aria-hidden
      />

      {/* Full-screen 3D (or 2D fallback) robot stage */}
      <div className="absolute inset-0 z-0">
        {use3d ? (
          <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [0, 0.15, 10], fov: 36 }}
            gl={{ antialias: true, alpha: true, powerPreference: 'default' }}
            style={{ width: '100%', height: '100%', background: 'transparent' }}
            onCreated={({ gl }) => {
              gl.domElement.addEventListener(
                'webglcontextlost',
                (e) => {
                  e.preventDefault()
                  setContextLost(true)
                },
                { once: true },
              )
            }}
          >
            <ResponsiveHeroCamera />
            {/* Pure lightweight lighting (no offscreen PMREM cubemap) for instant 60fps mobile startup */}
            <hemisphereLight args={['#f0f9ff', '#0f766e', 1.35]} />
            <ambientLight intensity={0.95} />
            <directionalLight position={[4, 6, 5]} intensity={2.8} />
            <directionalLight position={[-5, 2.5, 4]} intensity={1.55} color="#7dd3fc" />
            <directionalLight position={[0, 1.5, 7]} intensity={1.1} color="#fffbeb" />
            <spotLight position={[0, 5, -4]} angle={0.95} penumbra={1} intensity={3.5} color={rim} />

            <Suspense fallback={null}>
              <HeroRobotChoreography
                cooling={cooling}
                reducedMotion={reducedMotion}
                stageId={cue.id}
                stageDurationMs={stageDurationMs}
                stageStartedAtRef={stageStartedAtRef}
                onFirstFrame={handleFirstFrame}
              />
            </Suspense>
          </Canvas>
        ) : (
          <div className="flex h-full w-full items-center justify-center px-6">
            <div key={stageIndex} className="w-full max-w-[340px]">
              <RobotSilhouette
                parts={parts}
                missionProgress={missionProgress}
                mode={mode}
                dockingPart={null}
                celebrateAction={cue.id}
                rewards={[]}
              />
            </div>
          </div>
        )}
      </div>

      {/* Full-screen celebratory confetti */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden>
        {CONFETTI.map((item, idx) => (
          <span
            key={idx}
            className="animate-hero-confetti absolute bottom-[12%] text-3xl sm:text-4xl"
            style={{
              left: `${item.x}%`,
              animationDelay: `${item.delay}s`,
            }}
          >
            {item.emoji}
          </span>
        ))}
      </div>

      {/* Top HUD */}
      <div
        className="relative z-20 flex flex-col items-center px-5 text-center"
        style={{ paddingTop: 'max(1.25rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))' }}
      >
        <span className="rounded-full bg-white/12 px-4 py-1 font-display text-xs font-bold tracking-[0.22em] text-amber-200 ring-1 ring-amber-300/35 backdrop-blur-md">
          MISSION COMPLETE · 7/7
        </span>
        <h2 className="mt-2 font-display text-3xl font-black tracking-tight text-amber-50 drop-shadow-[0_4px_16px_rgba(0,0,0,0.45)] sm:text-4xl">
          {robotName} 완성!
        </h2>
        <div key={stageIndex} className="mt-3 animate-celebrate-badge">
          <span className="inline-block rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400 px-5 py-2 font-display text-base font-black text-slate-900 shadow-lg shadow-amber-500/45 sm:text-lg">
            {cue.badge}
          </span>
        </div>
      </div>

      {/* Bottom HUD — leaves bottom-left clear for the fixed SoundToggle */}
      <div
        className="relative z-20 mx-auto w-full max-w-md px-5 pl-20"
        style={{ paddingBottom: 'max(1.5rem, calc(env(safe-area-inset-bottom, 0px) + 1rem))' }}
      >
        <div className="rounded-2xl bg-slate-950/65 px-4 py-3 ring-1 ring-white/15 backdrop-blur-md">
          {/* 4-step stage tracker */}
          <div className="mb-2 flex items-center gap-1.5" aria-label="로봇 동작 단계">
            {HERO_STAGE_CUES.map((step, idx) => {
              const active = idx === stageIndex
              const completed = idx < stageIndex
              return (
                <span
                  key={step.id}
                  className={`flex-1 rounded-full py-0.5 text-center font-display text-[11px] font-bold ${
                    active
                      ? 'bg-amber-300 text-slate-950 shadow-sm shadow-amber-400/50'
                      : completed
                        ? 'bg-teal-400/25 text-teal-200'
                        : 'bg-white/10 text-amber-100/55'
                  }`}
                >
                  {idx + 1}. {step.shortLabel}
                </span>
              )
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs font-bold text-amber-100/90 sm:text-sm">
            <span className="truncate">{cue.subtitle}</span>
            <span className="shrink-0 font-display text-amber-300 tabular-nums">
              {secondsLeft}초
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
            {ready && (
              <div
                className="animate-hero-progress h-full origin-left rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-teal-300"
                style={{ animationDuration: `${HERO_ACTION_DURATION_MS}ms` }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
