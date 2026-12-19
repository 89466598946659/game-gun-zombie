// 生涯记录、勋章和结算战报。
import { accuracy, medals, waveNames, type Game } from './game'
import { maps } from './config/maps'
import type { Records } from './records'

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

export function drawCollection(title: HTMLElement, list: HTMLElement, career: Records['career']) {
  title.textContent = `勋章 ${career.earned.filter(Boolean).length}/${medals.length}　通关 ${career.wins} 次　最高 ${career.streak} 连杀`
  list.replaceChildren()
  medals.forEach(({ name, goal }, i) => line(list, name, `第 ${i + 1} 波 · ${goal}`, career.earned[i]))
}

export function reportCard(game: Game, { career, bestWave }: Records) {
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
