import { waves, waveNames, rushStart, rushSize, pacing, spawnGap } from './config/waves.ts'
import { enemyTypes, type EnemyKind } from './config/enemies.ts'

import { approaches, type Approach, type MapId } from './config/maps.ts'

export type Mode = 'campaign' | 'endless' | 'rapid'
export const abilities = {
  armor: { name: '铁甲', detail: '前 12 点伤害由护甲吸收' },
  rally: { name: '号令', detail: '附近敌人移速提高 35%' },
  assault: { name: '猛攻', detail: '围栏攻击蓄力速度提高 50%' },
}
const abilityKeys = Object.keys(abilities) as (keyof typeof abilities)[]
const events = {
  normal: '常规防守',
  sprint: '狂奔之夜 · 跑者增援',
  armor: '重装部队 · 盾兵增援',
  blood: '血月 · 加速 15% / 双倍补给',
  drought: '弹药危机 · 换弹慢 30% / 双倍补给',
  calm: '短暂宁静 · 敌人减少 25%',
}
const pool = ['sprint', 'armor', 'blood', 'drought', 'calm'] as const

// 提前生成下一波，商店重绘与重抽强化都不会改变预告。
export function planWave(mode: Mode, wave: number, random: () => number, map: MapId = 'quarry') {
  const indoor = map === 'hospital' || map === 'lab'
  const roster: EnemyKind[] = []
  const pods: { start: number; path: Approach }[] = []
  if (mode === 'rapid') {
    // 极速模式按时间生成增援，不使用固定波次名单。
    return {
      ability: abilityKeys[Math.floor(random() * abilityKeys.length)], roster, pods, stage: 0, indoor,
      name: '极速防守', weather: 0, event: 'normal' as const, description: '守住 90 秒',
      bounty: 0, limit: 14, speed: 1, bossHp: enemyTypes.boss.hp, rush: -1, size: 0, gap: () => 0,
    }
  }
  const endless = mode === 'endless'
  const stage = wave % waves.length
  const cycle = Math.floor(wave / waves.length)
  const event = endless && wave > 0 && stage !== waves.length - 1 ? pool[Math.floor(random() * pool.length)] : 'normal'
  const count = Math.ceil(Math.min(60, waves[stage].length + cycle * 5) * (event === 'calm' ? .75 : 1))
  if (!endless || wave === 0) roster.push(...waves[stage])
  else for (let i = 0; i < count; i++) {
    const roll = random()
    const special = Math.min(.42, .16 + cycle * .04) + (event === 'armor' ? .2 : 0)
    if (stage === waves.length - 1 && i === Math.floor(count * .45)) roster.push('boss')
    else if (i === 1 || (event === 'armor' && i % 4 === 0)) roster.push('shield')
    else if (event === 'sprint' && i % 2 === 0) roster.push('runner')
    else if (roll < special) roster.push(roll < special / 2 ? 'shield' : 'heavy')
    else roster.push(roll < special + (stage === 1 ? .42 : .25) ? 'runner' : 'walker')
  }
  // 保留首领和原有的出场节奏。城市额外插入小队，避免挤掉监工。
  if (map !== 'quarry') {
    for (let i = 3; i < roster.length; i += map === 'city' ? 6 : 9) {
      if (roster[i] !== 'boss') roster[i] = 'bomber'
    }
    if (map === 'city') {
      const extras = Math.min(60 - roster.length, Math.ceil(roster.length / 4))
      for (let i = 0; i < extras; i++) roster.splice(2 + i * 4, 0, i % 2 ? 'runner' : 'walker')
    }
  }
  let rush = endless ? Math.floor(count * .45) : rushStart[stage]
  if (indoor) {
    for (let i = 0; i < roster.length; i++) {
      if (roster[i] === 'boss') continue
      if (map === 'hospital') {
        if (i % 8 === 1) roster[i] = 'screamer'
        else if (i % 10 === 6 && stage > 0) roster[i] = 'spitter'
        else if (i % 3 === 2) roster[i] = 'runner'
      } else if (i % 6 === 1) roster[i] = 'spitter'
      else if (i % 7 === 2) roster[i] = 'screamer'
    }
    if (map === 'lab') {
      // 培养舱占用预告名单的两个位置，避开监工，计数和同屏上限沿用原规则。
      if (roster.slice(rush, rush + 2).includes('boss')) rush = roster.indexOf('boss') - 2
      roster[rush] = 'screamer'
      roster[rush + 1] = 'spitter'
      pods.push({ start: rush, path: approaches.pod })
      // 后排舱借用名单中较晚的一对，保持原有种类、人数和监工位置。
      const rear = Math.max(rush + 3, Math.floor(roster.length * .75))
      for (let i = rear; i + 1 < roster.length; i++) {
        if (roster[i] === 'boss' || roster[i + 1] === 'boss') continue
        pods.push({ start: i, path: approaches.rearPod })
        break
      }
    }
  }
  const ability = roster.includes('boss') ? abilityKeys[Math.floor(random() * abilityKeys.length)] : undefined
  return {
    ability, roster, pods, stage, indoor, name: indoor && stage === 4 ? '隔离区监工' : waveNames[stage], weather: event === 'blood' ? 4 : stage,
    event, description: events[event], bounty: event === 'blood' || event === 'drought' ? 2 : 1,
    limit: endless ? Math.min(14, 7 + cycle) : stage === waves.length - 1 ? pacing.finalLimit : Infinity,
    speed: Math.min(1.65, (1 + cycle * .09) * (event === 'blood' ? 1.15 : 1)),
    bossHp: enemyTypes.boss.hp + Math.min(180, cycle * 15),
    rush,
    size: endless ? Math.min(8, rushSize[stage] + cycle) : rushSize[stage],
    gap(count: number) {
      if (!endless || !wave) return spawnGap(stage, count)
      const group = [1, 2, 3, 4, 2][stage]
      return count % group ? .48 : Math.max(.48, 1.95 - stage * .17 - cycle * .16) * group
    },
  }
}
