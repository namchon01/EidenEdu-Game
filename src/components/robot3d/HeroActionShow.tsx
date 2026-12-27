import { Environment, Lightformer } from '@react-three/drei'
import { Canvas, useFrame, useStore, useThree } from '@react-three/fiber'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DoubleSide, type Group, type Mesh, type PerspectiveCamera } from 'three'
import { playHeroActionShow } from '../../audio/celebrate'
import { unlockAudio } from '../../audio/soundEngine'
import { PART_ANCHORS } from '../../hooks/useAssembly'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type { GameMode, PartId } from '../../types/game'
import { hasWebGL } from '../../utils/webgl'
import { RobotSilhouette } from '../RobotSilhouette'
import { buildSkin } from './materials'
import { ArmsPart } from './parts/ArmsPart'
import { BodyPart } from './parts/BodyPart'
import { BoosterPart } from './parts/BoosterPart'
import { FeetPart } from './parts/FeetPart'
import { HeadPart } from './parts/HeadPart'
import { LegsPart } from './parts/LegsPart'
import { ShieldPart } from './parts/ShieldPart'

export const HERO_ACTION_DURATION_MS = 5000

const FLOOR_Y = -1.98

interface StageCue {
  untilMs: number
  badge: string
  subtitle: string
}

const STAGE_CUES: StageCue[] = [
  { untilMs: 1300, badge: '⚡ 파워 업! 폴짝 점프!', subtitle: '완성된 로봇이 힘차게 뛰어올라요!' },
  { untilMs: 2500, badge: '🌀 빙글빙글 히어로 스핀!', subtitle: '멋진 갑옷과 날개를 뽐내요!' },
  { untilMs: 3800, badge: '🎉 신나는 승리 댄스!', subtitle: '팔을 흔들며 축하 춤을 춰요!' },
  { untilMs: 5000, badge: '🚀 로켓 부스터 출동!', subtitle: '곧 히어로 출동식이 시작돼요!' },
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
    const neededHeight = aspect < 0.65 ? 6.1 : 5.4
    const neededWidth = 3.55
    const distForH = neededHeight / (2 * tanHalfV)
    const distForW = neededWidth / (2 * tanHalfV * Math.max(aspect, 0.36))
    const dist = Math.max(distForH, distForW)
    cam.position.set(0, 0.05, dist)
    cam.lookAt(0, -0.05, 0)
    cam.updateProjectionMatrix()
  }, [store, width, height])

  return null
}

interface ChoreographyProps {
  cooling: boolean
  reducedMotion: boolean
  onFirstFrame: () => void
}

function HeroRobotChoreography({ cooling, reducedMotion, onFirstFrame }: ChoreographyProps) {
  const skin = useMemo(() => buildSkin(cooling, false), [cooling])
  const rootRef = useRef<Group>(null)
  const headRef = useRef<Group>(null)
  const armsRef = useRef<Group>(null)
  const boosterRef = useRef<Group>(null)
  const shieldRef = useRef<Group>(null)
  const ringRef = useRef<Mesh>(null)
  const pulseRingRef = useRef<Mesh>(null)
  const startedAt = useRef<number | null>(null)
  const signaled = useRef(false)

  useFrame((_, delta) => {
    const g = rootRef.current
    if (!g) return

    if (!signaled.current) {
      signaled.current = true
      startedAt.current = performance.now()
      onFirstFrame()
    }

    const elapsedMs = Math.min(
      HERO_ACTION_DURATION_MS,
      performance.now() - (startedAt.current ?? performance.now()),
    )
    const t = elapsedMs / 1000

    if (reducedMotion) {
      g.position.set(0, 0, 0)
      g.rotation.set(0, Math.sin(t * 0.8) * 0.2, 0)
      g.scale.setScalar(1)
      return
    }

    const head = headRef.current
    const arms = armsRef.current
    const booster = boosterRef.current
    const shield = shieldRef.current
    const ring = ringRef.current
    const pulseRing = pulseRingRef.current

    if (head) head.rotation.set(0, 0, 0)
    if (arms) arms.rotation.set(0, 0, 0)
    if (booster) booster.scale.setScalar(1)
    if (shield) {
      shield.position.set(...PART_ANCHORS.shield)
      shield.rotation.set(0, 0, 0)
    }

    if (t < 1.3) {
      // Stage 1 (0–1.3s): Power-up double jump with squash & stretch + happy arms up.
      const u = t / 1.3
      const hop = Math.abs(Math.sin(u * Math.PI * 2))
      g.position.set(0, hop * 0.65, 0)
      g.rotation.set(-hop * 0.08, Math.sin(u * Math.PI * 2) * 0.2, Math.sin(u * Math.PI * 4) * 0.06)
      const squash = 1 - (1 - hop) * 0.09
      g.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))
      if (arms) arms.rotation.set(-hop * 0.95, 0, 0)
      if (head) head.rotation.set(-hop * 0.18, 0, Math.sin(u * Math.PI * 4) * 0.1)
    } else if (t < 2.5) {
      // Stage 2 (1.3–2.5s): Full 360° heroic spin showing armor, shield, and wings.
      const u = (t - 1.3) / 1.2
      const ease = u * u * (3 - 2 * u)
      const lift = Math.sin(u * Math.PI)
      g.position.set(0, 0.14 + lift * 0.36, 0)
      g.rotation.set(0, ease * Math.PI * 2, Math.sin(u * Math.PI * 2) * 0.09)
      g.scale.setScalar(1 + lift * 0.09)
      if (arms) arms.rotation.set(-lift * 0.6, 0, 0)
      if (booster) booster.scale.setScalar(1 + lift * 0.15)
    } else if (t < 3.8) {
      // Stage 3 (2.5–3.8s): Joyful victory dance with rhythmic bounce, sway, and wave.
      const u = (t - 2.5) / 1.3
      const beat = u * Math.PI * 6
      g.position.set(Math.sin(beat) * 0.26, Math.abs(Math.sin(beat)) * 0.32, 0)
      g.rotation.set(
        Math.sin(u * Math.PI * 3) * 0.1,
        Math.sin(u * Math.PI * 3) * 0.55,
        Math.sin(beat) * 0.16,
      )
      g.scale.set(1 + Math.sin(beat * 2) * 0.05, 1 - Math.sin(beat * 2) * 0.04, 1)
      if (arms) arms.rotation.set(-0.65 - Math.abs(Math.sin(beat)) * 0.6, 0, Math.sin(beat) * 0.25)
      if (head) head.rotation.set(Math.sin(beat) * 0.14, Math.sin(beat * 0.5) * 0.28, Math.sin(beat) * 0.16)
    } else {
      // Stage 4 (3.8–5.0s): Rocket booster hover-launch pose facing front!
      const u = (t - 3.8) / 1.2
      const lift = Math.sin(Math.min(1, u * 1.15) * (Math.PI / 2))
      const hover = Math.sin(u * Math.PI * 6) * 0.05
      g.position.set(0, lift * 0.58 + hover, lift * 0.2)
      g.rotation.set(-lift * 0.18, Math.sin(u * Math.PI) * 0.2, 0)
      g.scale.set(1 - lift * 0.02, 1 + lift * 0.08, 1 - lift * 0.02)
      if (arms) arms.rotation.set(-0.45 - lift * 0.55, 0, 0)
      if (booster) booster.scale.setScalar(1 + lift * 0.22 + Math.sin(u * Math.PI * 10) * 0.05)
      if (shield) {
        shield.position.set(
          PART_ANCHORS.shield[0] + lift * 0.08,
          PART_ANCHORS.shield[1] + lift * 0.12,
          PART_ANCHORS.shield[2] + lift * 0.24,
        )
      }
    }

    if (ring) {
      ring.rotation.z += delta * 1.8
    }
    if (pulseRing) {
      const p = (t * 1.4) % 1
      const s = 0.75 + p * 1.35
      pulseRing.scale.set(s, s, 1)
      const mat = pulseRing.material as { opacity?: number }
      if (typeof mat.opacity === 'number') {
        mat.opacity = (1 - p) * 0.75
      }
    }
  })

  const ringColor = cooling ? '#38bdf8' : '#fbbf24'
  const accentRing = cooling ? '#7dd3fc' : '#2dd4bf'

  // Slight +X offset visually centers the robot+left-shield silhouette on portrait screens.
  return (
    <group position={[0.12, -0.05, 0]}>
      <group ref={rootRef}>
        <group ref={headRef} position={PART_ANCHORS.head}>
          <HeadPart skin={skin} spread={0} />
        </group>
        <group ref={armsRef} position={PART_ANCHORS.arms}>
          <ArmsPart skin={skin} spread={0} />
        </group>
        <group position={PART_ANCHORS.body}>
          <BodyPart skin={skin} spread={0} />
        </group>
        <group position={PART_ANCHORS.legs}>
          <LegsPart skin={skin} spread={0} />
        </group>
        <group position={PART_ANCHORS.feet}>
          <FeetPart skin={skin} spread={0} />
        </group>
        <group ref={shieldRef} position={PART_ANCHORS.shield}>
          <ShieldPart skin={skin} spread={0} />
        </group>
        <group ref={boosterRef} position={PART_ANCHORS.booster}>
          <BoosterPart skin={skin} spread={0} />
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

export function HeroActionShow({
  robotName,
  parts,
  missionProgress,
  mode,
  onComplete,
}: HeroActionShowProps) {
  const [supported] = useState(hasWebGL)
  const reducedMotion = useReducedMotion()
  const [ready, setReady] = useState(!supported)
  const [stageIndex, setStageIndex] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(5)
  const cooling = mode === 'cooling'

  const handleFirstFrame = useCallback(() => {
    setReady(true)
  }, [])

  // Safety fallback if WebGL context is created but never renders a frame.
  useEffect(() => {
    if (ready) return
    const id = window.setTimeout(() => setReady(true), 4500)
    return () => window.clearTimeout(id)
  }, [ready])

  // Arm audio right away (inside the user's tap session for iOS Safari).
  useEffect(() => {
    void unlockAudio()
  }, [])

  // Run the full 5-second visual countdown, stage cues, and synced audio once the robot is visible on screen.
  useEffect(() => {
    if (!ready) return

    const stopAudio = playHeroActionShow()
    navigator.vibrate?.([50, 40, 50, 40, 120])

    const stageTimers = STAGE_CUES.slice(0, -1).map((cue, idx) =>
      window.setTimeout(() => setStageIndex(idx + 1), cue.untilMs),
    )

    const countdownTimers = [4, 3, 2, 1].map((sec, idx) =>
      window.setTimeout(() => setSecondsLeft(sec), (idx + 1) * 1000),
    )

    const finishTimer = window.setTimeout(onComplete, HERO_ACTION_DURATION_MS)

    return () => {
      stopAudio()
      for (const id of stageTimers) window.clearTimeout(id)
      for (const id of countdownTimers) window.clearTimeout(id)
      window.clearTimeout(finishTimer)
    }
  }, [ready, onComplete])

  const cue = STAGE_CUES[stageIndex] ?? STAGE_CUES[STAGE_CUES.length - 1]!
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
        {supported ? (
          <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [0, 0.05, 10], fov: 36 }}
            gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
            style={{ width: '100%', height: '100%', background: 'transparent' }}
          >
            <ResponsiveHeroCamera />
            <hemisphereLight args={['#f0f9ff', '#0f766e', 1.1]} />
            <ambientLight intensity={0.7} />
            <directionalLight position={[4, 6, 5]} intensity={2.6} />
            <directionalLight position={[-5, 2.5, 4]} intensity={1.35} color="#7dd3fc" />
            <spotLight position={[0, 5, -4]} angle={0.95} penumbra={1} intensity={3.5} color={rim} />

            <Environment resolution={64} frames={1}>
              <Lightformer form="rect" intensity={3} position={[0, 3.2, 4]} scale={[7, 3, 1]} />
              <Lightformer
                form="rect"
                intensity={2.2}
                position={[-4.5, 1.2, 2]}
                rotation-y={Math.PI / 2}
                scale={[5, 3, 1]}
                color="#7dd3fc"
              />
              <Lightformer
                form="rect"
                intensity={2.2}
                position={[4.5, 1.2, 2]}
                rotation-y={-Math.PI / 2}
                scale={[5, 3, 1]}
                color={rim}
              />
            </Environment>

            <Suspense fallback={null}>
              <HeroRobotChoreography
                cooling={cooling}
                reducedMotion={reducedMotion}
                onFirstFrame={handleFirstFrame}
              />
            </Suspense>
          </Canvas>
        ) : (
          <div className="flex h-full w-full items-center justify-center px-6">
            <div className="w-full max-w-[340px]">
              <RobotSilhouette
                parts={parts}
                missionProgress={missionProgress}
                mode={mode}
                dockingPart={null}
                celebrateAction={
                  stageIndex === 0
                    ? 'jump'
                    : stageIndex === 1
                      ? 'spin'
                      : stageIndex === 2
                        ? 'dance'
                        : 'boost'
                }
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
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-amber-100/90 sm:text-sm">
            <span className="truncate">{cue.subtitle}</span>
            <span className="shrink-0 font-display text-amber-300 tabular-nums">
              {secondsLeft}초
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
            {ready && (
              <div className="animate-hero-progress h-full origin-left rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-teal-300" />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
