import { accuracy, medals, repairAmount, totalWaves, upgrades, weapons, type Game } from './game'
import { items, perks, type Perk } from './config/perks'
import { upgradeEffect } from './config/upgrades'
import { abilities } from './endless'
import { shotgunIndex } from './config/weapons'
import { weaponImages } from './weapon-art'

export function buildSummary(game: Game) {
  const combos = [
    game.rank('shatter') && game.rank('ice') && '冰冻追击',
    game.rank('reserves') && game.rank('magazine') && '全枪装填',
    game.rank('salvage') && game.rank('medic') && '溢出防御',
  ].filter(Boolean)
  const active = (Object.keys(game.ranks) as Perk[]).filter(key => perks[key][2] !== Infinity)
    .map(key => perks[key][0] + ' ×' + game.rank(key)).join(' · ') || '尚未选择强化'
  return combos.length ? active + ' ｜ 组合生效：' + combos.join('、') : active
}

type Button = (label: string, action: () => void, style: string) => HTMLButtonElement
type Panel = (title: string, summary: string, label: string, action: () => void) => HTMLButtonElement

export function drawSupplies(game: Game, drawPanel: Panel, makeButton: Button,
  homeButton: () => HTMLButtonElement, refresh: () => void, advance: () => void) {
  function waveReport() {
    const { kills, bestStreak, damage } = game.waveStats
    const rate = accuracy(game.waveStats)
    return `击退 ${kills} · 命中率 ${rate}% · 最高 ${bestStreak} 连杀 · 防线损失 ${damage}${game.endless ? '' : '%'}`
  }

  const choosing = game.choices.length > 0
  const plan = game.nextPlan!
  const next = drawPanel(choosing ? '选择强化' : '补给时间',
    `第 ${game.wave + 1} / ${game.endless ? '∞' : totalWaves} 波 · ${waveReport()}`,
    choosing ? `重抽 · ${game.rerollPrice} 点` : '开始下一波', choosing ? () => {
      game.reroll()
      refresh()
    } : advance)
  const preview = document.createElement('div')
  preview.className = 'forecast'
  const roster = plan.roster
  const runners = roster.filter(kind => kind === 'runner').length
  const heavies = roster.filter(kind => kind === 'heavy').length
  const walkers = roster.filter(kind => kind === 'walker').length
  const bombers = roster.filter(kind => kind === 'bomber').length
  const screamers = roster.filter(kind => kind === 'screamer').length
  const spitters = roster.filter(kind => kind === 'spitter').length
  const shields = roster.filter(kind => kind === 'shield').length
  const ability = plan.ability && abilities[plan.ability]
  const boss = ability ? ` / ${ability.name}监工 · ${ability.detail}` : ''
  preview.textContent = `下波 · ${plan.name} ${roster.length} 只 · 普通 ${walkers} / 奔跑 ${runners} / 重型 ${heavies}${bombers ? ' / 自爆 ' + bombers : ''}${shields ? ' / 持盾 ' + shields : ''}${screamers ? ' / 尖叫 ' + screamers : ''}${spitters ? ' / 喷吐 ' + spitters : ''}${boss}`
  const balance = document.createElement('strong')
  balance.textContent = `${game.credits} 补给点`
  preview.append(balance)
  const options = document.createElement('div')
  options.className = 'shop'
  const award = document.createElement('div')
  award.className = 'award'
  next.before(award, preview, options)
  next.after(homeButton())
  if (game.endless) award.textContent = `${plan.description} · ${shields ? '持盾者可直接爆头，或击碎盾牌' : '每五波迎战监工'}`
  if (choosing) {
    options.classList.add('perks')
    game.choices.forEach((key, i) => {
      const [name, detail, limit] = perks[key]
      const card = makeButton(name, () => { game.choose(key); refresh() }, 'small-button')
      const tag = document.createElement('small')
      tag.textContent = `0${i + 1}　/　${limit === Infinity ? '即时补给' : '本局强化'}`
      const note = document.createElement('span')
      note.textContent = detail
      card.prepend(tag)
      card.append(note)
      options.append(card)
    })
    next.disabled = game.credits < game.rerollPrice || !game.canReroll
    if (!game.canReroll) next.hidden = true
    return
  }
  function offer(name: string, detail: string, price: number | string, action: () => void) {
    const button = makeButton(name, () => {
      action()
      refresh()
    }, 'small-button')
    button.disabled = typeof price === 'number' ? game.credits < price : price !== '装备'
    const note = document.createElement('small')
    note.textContent = typeof price === 'number' ? `${price} 补给点` : price
    const description = document.createElement('span')
    description.className = 'shop-detail'
    description.textContent = detail
    button.append(description, note)
    options.append(button)
    return button
  }
  for (const [index, weapon] of weapons.entries()) {
    const price = game.weaponIndex === index ? '已装备' : game.unlocked[index] ? '装备' : weapon.price
    const detail = `放大 ${weapon.scopeZoom} 倍 · ${game.capacity(index)} 发`
    const card = offer(weapon.name, index === shotgunIndex ? detail + ' · 九弹丸近距击退' : detail, price, () => game.buy(index))
    if (index === shotgunIndex) {
      // 三层动作图共用同一张纹理，商店按静止姿势叠放。
      const preview = document.createElement('span')
      preview.className = 'shotgun-preview'
      preview.style.setProperty('--atlas', `url("${weaponImages[index]}")`)
      card.prepend(preview)
    } else {
      const image = document.createElement('img')
      image.src = weaponImages[index]
      image.alt = ''
      card.prepend(image)
    }
    card.classList.toggle('equipped', index === game.weaponIndex)
  }
  offer('修复防线', `完整度 ${game.health} → ${Math.min(game.maxHealth, game.health + repairAmount)}`,
    game.health === game.maxHealth ? '已完好' : game.repairPrice, () => game.repair())
  for (const key of ['armor', 'obstacle'] as const) {
    const { name, prices } = upgrades[key]
    const level = game.levels[key]
    const open = level < game.upgradeLimit
    const effect = key === 'armor' ? '减伤' : '近处减速'
    const change = open ? ` → ${upgradeEffect(key, level + 1)}%` : ''
    offer(`${name} · ${level}/${game.upgradeLimit} 级`, `${effect} ${upgradeEffect(key, level)}%${change}`,
      open ? prices[level] : '已满级', () => game.upgrade(key))
  }
  if (game.endless) {
    for (const key of ['grenade', 'barrier'] as const) {
      const { name, price, limit, hint } = items[key]
      const count = game.inventory[key]
      offer(`${name} · ${count}/${limit}`, hint, count === limit ? '已满' : price, () => game.buyItem(key))
    }
    const summary = document.createElement('p')
    summary.className = 'career-note'
    summary.textContent = `当前强化：${buildSummary(game)}`
    next.before(summary)
  } else {
    const earned = game.results[game.wave].medal
    award.classList.toggle('earned', earned)
    award.textContent = `${earned ? '◆ 获得' : '◇ 未获得'}「${medals[game.wave].name}」 · 下波目标　${medals[game.wave + 1].goal}`
  }
  next.focus({ preventScroll: true })
}
