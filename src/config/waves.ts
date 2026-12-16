import type { EnemyKind } from './enemies.ts'

// 敌人按列表顺序出场，每个数组对应一波。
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
// 每波突袭由第几个敌人触发（从 0 开始），以及突袭的总数（包括这个敌人）。
export const rushStart = [5, 7, 9, 12, 6]
export const rushSize = [3, 4, 4, 4, 4]

// 距下一个敌人出场的秒数，未加随机浮动。count 是已出场的数量。
export function spawnGap(wave: number, count: number) {
  const base = 2.55 - wave * 0.24
  const rest = count % 5 === 0 ? 1.1 : 0
  // 第 2 波成对出场：两个敌人间隔很短，之后再补足等待时间。
  if (wave === 1) return rest + (count % 2 ? 0.55 : 2 * base - 0.55)
  // 第 3 波的每个重型敌人身后都紧跟一个护卫。
  if (wave === 2) {
    const roster = waves[wave]
    if (roster[count - 1] === 'heavy') return rest + 0.45
    if (roster[count - 2] === 'heavy') return rest + 2 * base - 0.45
  }
  // 第 4 波四个一组出场，组与组之间停顿较长。
  if (wave === 3) return rest + (count % 4 ? 0.52 : 4 * base - 3 * 0.52)
  return base + rest
}

export const totalWaves = waves.length

// finalLimit：最后一波存活敌人达到此数时暂停出怪。
// speedStep：每波增加的速度。jitter：出怪间隔的随机浮动比例。
export const pacing = {
  firstSpawn: 0.9, rushDuration: 1.65, rushGap: 0.35, jitter: 0.1,
  earlyWait: 1.1, lateWait: 0.85, finalLimit: 7, speedStep: 0.0025,
} as const
