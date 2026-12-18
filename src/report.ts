// 生涯记录、勋章和结算战报。
import { accuracy, medals, waveNames, type Game } from './game'

import { maps } from './config/maps'

const key = 'outpost-07.career-v1'
const endlessKey = 'outpost-07.endless-wave'
export let bestWave = 0
try {
  const saved = Number(localStorage.getItem(endlessKey))
  if (Number.isSafeInteger(saved) && saved > 0) bestWave = saved
} catch { /* 本次打开期间仍可记录 */ }
const career = { cleared: 0, wins: 0, streak: 0, earned: medals.map(() => false) }

try {
  const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
  for (const stat of ['wins', 'streak'] as const) {
    if (Number.isSafeInteger(saved?.[stat]) && saved[stat] > 0) career[stat] = saved[stat]
  }
  // 旧版本只有采石场，历史通关次数再多也只推进一张图。
  career.cleared = Number.isInteger(saved?.cleared) && saved.cleared >= 0 && saved.cleared <= maps.length
    ? saved.cleared : Number(career.wins > 0)
  career.earned = medals.map((_, index) => saved?.earned?.[index] === true)
} catch {
  // 最高分单独存储，生涯数据损坏时不受影响。
}

export function clearedMaps() { return career.cleared }

// 每波结束后只能调用一次，因为通关次数也在这里累加。
export function saveWave(game: Game) {
  const result = game.results.at(-1)!
  if (game.endless) {
    if (result.cleared && game.wave + 1 > bestWave) {
      bestWave = game.wave + 1
      try { localStorage.setItem(endlessKey, String(bestWave)) } catch { /* 仅本次有效 */ }
    }
    return
  }
  if (result.medal) career.earned[game.wave] = true
  if (game.phase === 'won') {
    career.wins++
    const index = maps.findIndex(map => map.id === game.map)
    if (index === career.cleared) career.cleared++
  }
  career.streak = Math.max(career.streak, result.bestStreak)
  try {
    localStorage.setItem(key, JSON.stringify(career))
  } catch {
    // 存储不可用时，进度只在当前页面中保留。
  }
}

function line(parent: HTMLElement, title: string, detail: string, earned: boolean) {
  const row = document.createElement('div')
  row.className = 'result-row'
  row.classList.toggle('earned', earned)
  const name = document.createElement('strong')
  name.textContent = (earned ? '◆ ' : '◇ ') + title
  const description = document.createElement('span')
  description.textContent = detail
  row.append(name, description)
  parent.append(row)
}

export function drawCollection(title: HTMLElement, list: HTMLElement) {
  title.textContent = `勋章 ${career.earned.filter(Boolean).length}/${medals.length}　通关 ${career.wins} 次　最高 ${career.streak} 连杀`
  list.replaceChildren()
  medals.forEach(({ name, goal }, i) => line(list, name, `第 ${i + 1} 波 · ${goal}`, career.earned[i]))
}

export function reportCard(game: Game) {
  const card = document.createElement('div')
  card.className = 'report-card'
  const totals = game.totals
  const map = maps.find(entry => entry.id === game.map)!
  const location = document.createElement('p')
  location.className = 'career-note'
  location.textContent = `${map.name} · ${game.endless ? '无尽生存' : '战役通关 ' + career.cleared + ' / ' + maps.length}`
  card.append(location)
  const metrics = document.createElement('div')
  metrics.className = 'report-metrics'
  for (const [label, value] of [
    ['击退', totals.kills], ['命中率', accuracy(totals) + '%'], ['最高连杀', totals.bestStreak],
    game.endless ? ['守住波次', game.wave] : ['本局勋章', game.results.filter(w => w.medal).length + '/' + medals.length],
  ]) {
    const cell = document.createElement('div')
    cell.textContent = String(label)
    const number = document.createElement('strong')
    number.textContent = String(value)
    cell.append(number)
    metrics.append(cell)
  }
  card.append(metrics)
  game.results.forEach((w, i) => {
    if (game.endless) {
      const number = game.wave + 2 - game.results.length + i
      line(card, `第 ${number} 波 · ${w.cleared ? '守住' : '失守'}`, `击退 ${w.kills} · 损失 ${w.damage}`, w.cleared)
      return
    }
    const status = !w.cleared ? '失守' : w.medal ? medals[i].name : '未获勋章'
    line(card, `0${i + 1}  ${game.plan.indoor && i === 4 ? '隔离区监工' : waveNames[i]}`, `击退 ${w.kills} · 损失 ${w.damage}% · ${status}`, w.medal)
  })
  const footer = document.createElement('p')
  footer.className = 'career-note'
  footer.textContent = game.endless ? `最近五波 · 历史最高守住 ${bestWave} 波` : `累计通关 ${career.wins} 次　历史最高 ${career.streak} 连杀　已收集 ${career.earned.filter(Boolean).length}/${medals.length} 枚`
  card.append(footer)
  return card
}
