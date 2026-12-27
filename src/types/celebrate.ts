/** Kid-friendly robot victory moves after a mission finishes. */
export type CelebrateAction = 'jump' | 'spin' | 'wave' | 'dance' | 'boost' | 'wiggle'

export interface CelebrateEvent {
  action: CelebrateAction
  key: number
  label: string
}

export const CELEBRATE_ACTIONS: CelebrateAction[] = [
  'jump',
  'spin',
  'wave',
  'dance',
  'boost',
  'wiggle',
]

export const CELEBRATE_LABELS: Record<CelebrateAction, string> = {
  jump: '폴짝 점프!',
  spin: '빙글빙글 스핀!',
  wave: '팔 흔들기!',
  dance: '신나는 댄스!',
  boost: '부스터 출동!',
  wiggle: '통통 흔들기!',
}

export function pickCelebrateAction(seed = Date.now()): CelebrateAction {
  return CELEBRATE_ACTIONS[seed % CELEBRATE_ACTIONS.length]!
}

/** Keep badge/SFX/voice and 3D pose in sync; long enough to notice after looking up from stamps. */
export const CELEBRATE_MS = 3600
