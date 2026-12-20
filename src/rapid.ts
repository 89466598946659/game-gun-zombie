import { boosts, supplyOrder, type Boost, type Challenge } from './challenges.ts'
import type { EnemyKind } from './config/enemies.ts'
import { approaches, podWarningTime, type Approach, type MapId } from './config/maps.ts'

export const rapidDuration = 90
export const rapidChain = 3
export const bossBonus = 500
const stages = [
  { start: 0, name: '热身', gap: 1.25 },
  { start: 15, name: '突袭', gap: .98 },
  { start: 35, name: '变异', gap: .84 },
  { start: 55, name: '尸潮', gap: .58 },
  { start: 70, name: '决战', gap: .8 },
]

export function rapidMultiplier(streak: number) {
  return streak >= 30 ? 4 : streak >= 20 ? 3 : streak >= 10 ? 2 : streak >= 5 ? 1.5 : 1
}

export function rapidGrade(score: number) {
  return score >= 6000 ? 'SSS' : score >= 4500 ? 'SS' : score >= 3500 ? 'S'
    : score >= 2500 ? 'A' : score >= 1500 ? 'B' : 'C'
}

function reinforcement(map: MapId, stage: number, index: number): EnemyKind {
  if (!stage) return index % 4 === 3 ? 'runner' : 'walker'
  if (stage >= 2) {
    if (map !== 'quarry' && index % 8 === 3) return 'bomber'
    if (map === 'hospital' || map === 'lab') {
      if (index % 10 === 2) return 'screamer'
      if (index % 12 === 6) return 'spitter'
    }
    if (index % 6 === 1) return 'heavy'
  }
  if (index % 7 === 4) return 'shield'
  return index % 2 || map === 'hospital' ? 'runner' : 'walker'
}

// 挑战时钟持续走，普通增援、培养舱预警和连杀跟随时停。按时间推进，拥堵时不积压增援。
export class RapidRun {
  readonly challenge: Challenge
  readonly date: string
  readonly supplies: Boost[]
  readonly newMedals: string[] = []
  private readonly offset: number
  drops = 0
  time = 0

  constructor(random: () => number, challenge: Challenge, date: string) {
    this.challenge = challenge
    this.date = date
    this.supplies = supplyOrder(random)
    this.offset = challenge === 'daily' ? Math.floor(random() * 120) : 0
  }

  get boostSeconds() {
    if (!this.drops) return 0
    return Math.max(0, Math.ceil(this.drops * 20 + boosts[this.supplies[this.drops - 1]].duration - this.time - 1e-8))
  }

  get boost() { return this.boostSeconds ? this.supplies[this.drops - 1] : undefined }

  killScore(reward: number, head: boolean, streak: number) {
    const precision = head && this.challenge === 'precision' ? 2 : 1
    return Math.round(reward * rapidMultiplier(streak) * precision * (this.boost === 'score' ? 2 : 1))
  }

  stage = 0
  bossKilled = false
  headKills = 0
  private count = 0
  private gap = .5
  private pod = 0
  private podDelay = 0
  pending?: { path: Approach }

  get name() { return stages[this.stage].name }
  get seconds() { return Math.max(0, Math.ceil(rapidDuration - this.time - 1e-8)) }
  get warning() { return Math.ceil(this.podDelay) }

  advance(dt: number, worldDt: number, map: MapId, living: number,
    enter: (kind: EnemyKind, path?: Approach, side?: number) => void) {
    this.time = Math.min(rapidDuration, this.time + dt)
    if (this.time + 1e-8 >= rapidDuration) {
      this.time = rapidDuration
      return
    }
    this.drops = Math.min(this.supplies.length, Math.floor((this.time + 1e-8) / 20))
    while (this.stage + 1 < stages.length && this.time + 1e-8 >= stages[this.stage + 1].start) {
      this.stage++
      if (this.stage === stages.length - 1) {
        enter('boss')
        living++
      }
    }
    if (!worldDt) return
    const limit = this.stage < stages.length - 1 ? 13 : 14
    if (map === 'lab' && this.pod < 2 && this.stage >= this.pod + 2) {
      if (!this.pending) {
        this.pending = { path: this.pod ? approaches.rearPod : approaches.pod }
        this.podDelay = podWarningTime
      } else {
        this.podDelay = Math.max(0, this.podDelay - worldDt)
        if (!this.podDelay && living <= limit - 2) {
          enter('screamer', this.pending.path, -1)
          enter('spitter', this.pending.path, 1)
          this.pending = undefined
          this.pod++
          this.gap = 1
          return
        }
      }
    }
    this.gap -= worldDt
    // 预留监工和即将破舱的两个位置，最多同时 14 只。
    const cap = limit - (this.pending ? 2 : 0)
    if (living >= cap) {
      this.gap = Math.max(0, this.gap)
      return
    }
    if (this.gap > 1e-8) return
    enter(reinforcement(map, this.stage, this.count++ + this.offset))
    this.gap += stages[this.stage].gap * (map === 'city' ? .8 : 1)
  }
}
