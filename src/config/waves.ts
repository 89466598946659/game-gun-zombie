import type { EnemyKind } from './enemies.ts'

export const waves: readonly (readonly EnemyKind[])[] = [
  [
    'walker', 'walker', 'walker', 'runner', 'walker',
    'walker', 'runner', 'walker', 'walker', 'walker', 'runner',
  ],
  [
    'walker', 'runner', 'walker', 'walker', 'runner',
    'walker', 'walker', 'runner', 'walker', 'walker',
    'runner', 'walker', 'runner', 'walker',
  ],
  [
    'walker', 'runner', 'heavy', 'walker', 'runner',
    'walker', 'heavy', 'runner', 'walker', 'walker',
    'runner', 'heavy', 'walker', 'runner', 'walker', 'heavy', 'walker',
  ],
  [
    'runner', 'walker', 'heavy', 'walker', 'runner',
    'walker', 'heavy', 'runner', 'walker', 'heavy',
    'runner', 'walker', 'runner', 'heavy', 'walker',
    'runner', 'walker', 'heavy', 'runner', 'walker',
  ],
  [
    'runner', 'heavy', 'walker', 'runner', 'walker',
    'heavy', 'runner', 'runner', 'heavy', 'walker',
    'runner', 'boss', 'walker', 'runner', 'walker',
    'heavy', 'runner', 'walker', 'runner', 'heavy',
    'walker', 'runner', 'heavy', 'walker',
  ],
]
export const waveNames = ['初次接触', '双路突袭', '重型护卫', '集群围攻', '矿场监工']

export const conditions = ['黄昏', '落日', '暮雾', '夜雨', '雷暴']
export const rushStart = [5, 7, 9, 12, 6]
export const rushSize = [3, 4, 4, 4, 4]

export function spawnGap(wave: number, count: number) {
  const base = 2.55 - wave * 0.24
  const rest = count % 5 === 0 ? 1.1 : 0
  if (wave === 1) return rest + (count % 2 ? 0.55 : 2 * base - 0.55)
  if (wave === 2) {
    const roster = waves[wave]
    if (roster[count - 1] === 'heavy') return rest + 0.45
    if (roster[count - 2] === 'heavy') return rest + 2 * base - 0.45
  }
  if (wave === 3) return rest + (count % 4 ? 0.52 : 4 * base - 3 * 0.52)
  return base + rest
}

export const totalWaves = waves.length

export const pacing = {
  firstSpawn: 0.9, rushDuration: 1.65, rushGap: 0.35, jitter: 0.1,
  earlyWait: 1.1, lateWait: 0.85, finalLimit: 7, speedStep: 0.0025,
} as const
