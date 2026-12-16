import { accuracy, medals, waveNames, type Game } from './game'

const key = 'outpost-07.career-v1'
const career = { wins: 0, streak: 0, earned: medals.map(() => false) }

try {
  const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
  for (const stat of ['wins', 'streak'] as const) {
    if (Number.isSafeInteger(saved?.[stat]) && saved[stat] > 0) career[stat] = saved[stat]
  }
  career.earned = medals.map((_, index) => saved?.earned?.[index] === true)
} catch {
  // The high score is stored independently and survives malformed career data.
}

export function saveWave(game: Game) {
  const result = game.results[game.wave]
  if (result.medal) career.earned[game.wave] = true
  if (game.phase === 'won') career.wins++
  career.streak = Math.max(career.streak, result.bestStreak)
  try {
    localStorage.setItem(key, JSON.stringify(career))
  } catch {
    // Retain progress for the open tab when storage is unavailable.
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
  const metrics = document.createElement('div')
  metrics.className = 'report-metrics'
  for (const [label, value] of [
    ['击退', totals.kills], ['命中率', accuracy(totals) + '%'], ['最高连杀', totals.bestStreak],
    ['本局勋章', game.results.filter(w => w.medal).length + '/' + medals.length],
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
    const status = !w.cleared ? '失守' : w.medal ? medals[i].name : '未获勋章'
    line(card, `0${i + 1}  ${waveNames[i]}`, `击退 ${w.kills} · 损失 ${w.damage}% · ${status}`, w.medal)
  })
  const footer = document.createElement('p')
  footer.className = 'career-note'
  footer.textContent = `累计通关 ${career.wins} 次　历史最高 ${career.streak} 连杀　已收集 ${career.earned.filter(Boolean).length}/${medals.length} 枚`
  card.append(footer)
  return card
}
