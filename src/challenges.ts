import { maps } from './config/maps.ts'
import type { Game } from './game.ts'

export const challenges = {
  standard: { name: '标准防守', note: '四把武器自由切换，击退监工额外获得 500 分。' },
  daily: { name: '每日挑战', note: '今日地图、敌人和空投固定，午夜轮换。临时开放地图，不影响战役进度。' },
  shotgun: { name: '霰弹专场', note: '只能使用泵动霰弹枪，手雷和路障照常可用。近距离集中弹丸，击退贴近防线的敌人。' },
  precision: { name: '爆头双倍', note: '爆头击杀得分翻倍，可叠加连杀和双倍积分。监工额外奖励固定。' },
}
export type Challenge = keyof typeof challenges

export const boosts = {
  ammo: { name: '无限弹药', duration: 8, detail: '射击不消耗弹药' },
  fire: { name: '火力全开', duration: 8, detail: '射速提高 50%' },
  score: { name: '双倍积分', duration: 10, detail: '击杀得分翻倍' },
  pierce: { name: '穿甲弹', duration: 8, detail: '射击穿过盾牌' },
  repair: { name: '紧急维修', duration: 0, detail: '防线恢复 20 点' },
  ice: { name: '冰冻弹', duration: 10, detail: '命中减速 35%，持续 2 秒' },
}
export type Boost = keyof typeof boosts

export function supplyOrder(random: () => number) {
  const pool = Object.keys(boosts) as Boost[]
  return Array.from({ length: 4 }, () => pool.splice(Math.floor(random() * pool.length), 1)[0])
}

// 先取本地日历日期，再按整天编号，避免夏令时导致同一天出现两套挑战。
export function dailyChallenge(date = new Date()) {
  const midnight = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  const day = midnight / 86400000
  return { date: new Date(midnight).toISOString().slice(0, 10), map: maps[day % maps.length].id, seed: day }
}

export function dailyRandom(seed: number) {
  // 先推进两步，避免相邻日期的第一次抽取长期落在同一个区间。
  let state = ((seed + 1) * 48271 % 2147483647) * 48271 % 2147483647
  return () => (state = state * 48271 % 2147483647) / 2147483647
}

export const rapidMedals = [
  { id: 'survive', name: '坚守九十秒', goal: '任意极速玩法获胜', met: (g: Game) => g.phase === 'won' },
  { id: 'chain', name: '势不可挡', goal: '单局达成 30 连杀', met: (g: Game) => g.totals.bestStreak >= 30 },
  { id: 'boss', name: '终结监工', goal: '击退决战监工', met: (g: Game) => g.rapid?.bossKilled },
  { id: 'daily', name: '当日值守', goal: '守住每日挑战', met: (g: Game) => g.rapid?.challenge === 'daily' && g.phase === 'won' },
  { id: 'shotgun', name: '近战专家', goal: '守住霰弹专场', met: (g: Game) => g.rapid?.challenge === 'shotgun' && g.phase === 'won' },
  { id: 'precision', name: '神枪手', goal: '爆头双倍单局爆头击杀 30 只', met: (g: Game) => g.rapid?.challenge === 'precision' && g.rapid.headKills >= 30 },
] as const
